# ---------------------------------------------------------------------------
# Network: dedicated VPC with one public subnet
# ---------------------------------------------------------------------------
data "aws_availability_zones" "available" {
  state = "available"
}

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "clinicflow-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "clinicflow-igw" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = var.public_subnet_cidr
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true
  tags                    = { Name = "clinicflow-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
  tags = { Name = "clinicflow-public-rt" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

# ---------------------------------------------------------------------------
# The existing control server (created by hand once, everything else is code)
# ---------------------------------------------------------------------------
data "aws_instance" "control" {
  instance_id = var.control_instance_id
}

locals {
  control_cidr = "${data.aws_instance.control.public_ip}/32"
}

# ---------------------------------------------------------------------------
# Security groups
# ---------------------------------------------------------------------------
resource "aws_security_group" "app" {
  name        = "clinicflow-app"
  description = "ClinicFlow app server"
  vpc_id      = aws_vpc.main.id

  ingress {
    description = "Website"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "SSH from the control server (Ansible / Jenkins deploys)"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [local.control_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "clinicflow-app-sg" }
}

resource "aws_security_group" "monitoring" {
  name        = "clinicflow-monitoring"
  description = "Prometheus, Grafana and Alertmanager"
  vpc_id      = aws_vpc.main.id

  ingress {
    description = "Grafana"
    from_port   = 3000
    to_port     = 3000
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  ingress {
    description = "Prometheus"
    from_port   = 9090
    to_port     = 9090
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  ingress {
    description = "Alertmanager"
    from_port   = 9093
    to_port     = 9093
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  ingress {
    description = "SSH from the control server"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [local.control_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "clinicflow-monitoring-sg" }
}

# Prometheus scrapes the app server over the private network only.
resource "aws_vpc_security_group_ingress_rule" "app_from_monitoring" {
  for_each = {
    backend-metrics = 5000
    node-exporter   = 9100
    cadvisor        = 8081
  }
  security_group_id            = aws_security_group.app.id
  referenced_security_group_id = aws_security_group.monitoring.id
  from_port                    = each.value
  to_port                      = each.value
  ip_protocol                  = "tcp"
  description                  = "${each.key} from monitoring"
}

# Open the control server's web ports (Jenkins, SonarQube, app on Kubernetes)
resource "aws_vpc_security_group_ingress_rule" "control_web" {
  for_each = {
    jenkins   = 8080
    sonarqube = 9000
    k8s-app   = 30080
  }
  security_group_id = tolist(data.aws_instance.control.vpc_security_group_ids)[0]
  cidr_ipv4         = each.key == "jenkins" ? "0.0.0.0/0" : var.admin_cidr # Jenkins must receive GitHub webhooks
  from_port         = each.value
  to_port           = each.value
  ip_protocol       = "tcp"
  description       = "clinicflow ${each.key}"
}

# The monitoring server also watches the control server (node exporter + Jenkins metrics).
resource "aws_vpc_security_group_ingress_rule" "control_from_monitoring" {
  security_group_id = tolist(data.aws_instance.control.vpc_security_group_ids)[0]
  cidr_ipv4         = "${aws_instance.monitoring.public_ip}/32"
  from_port         = 9100
  to_port           = 9100
  ip_protocol       = "tcp"
  description       = "clinicflow node exporter from monitoring"
}

# ---------------------------------------------------------------------------
# Servers
# ---------------------------------------------------------------------------
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

resource "aws_key_pair" "clinicflow" {
  key_name   = "clinicflow-control"
  public_key = file(pathexpand(var.public_key_path))
}

resource "aws_instance" "app" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.app_instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.app.id]
  key_name               = aws_key_pair.clinicflow.key_name

  root_block_device {
    volume_size = 20
    volume_type = "gp3"
    encrypted   = true
  }
  metadata_options {
    http_tokens = "required" # IMDSv2 only
  }
  tags = { Name = "clinicflow-app", Role = "app" }
}

resource "aws_instance" "monitoring" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.monitoring_instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.monitoring.id]
  key_name               = aws_key_pair.clinicflow.key_name

  root_block_device {
    volume_size = 20
    volume_type = "gp3"
    encrypted   = true
  }
  metadata_options {
    http_tokens = "required"
  }
  tags = { Name = "clinicflow-monitoring", Role = "monitoring" }
}

# ---------------------------------------------------------------------------
# Hand the new servers to Ansible
# ---------------------------------------------------------------------------
resource "local_file" "ansible_inventory" {
  filename        = "${path.module}/../ansible/inventory.ini"
  file_permission = "0644"
  content = templatefile("${path.module}/inventory.tftpl", {
    app_public         = aws_instance.app.public_ip
    app_private        = aws_instance.app.private_ip
    monitoring_public  = aws_instance.monitoring.public_ip
    monitoring_private = aws_instance.monitoring.private_ip
    control_public     = data.aws_instance.control.public_ip
    key                = pathexpand(var.private_key_path)
  })
}
