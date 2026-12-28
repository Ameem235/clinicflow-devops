output "app_url" {
  value = "http://${aws_instance.app.public_ip}"
}
output "grafana_url" {
  value = "http://${aws_instance.monitoring.public_ip}:3000"
}
output "prometheus_url" {
  value = "http://${aws_instance.monitoring.public_ip}:9090"
}
output "jenkins_url" {
  value = "http://${data.aws_instance.control.public_ip}:8080"
}
output "sonarqube_url" {
  value = "http://${data.aws_instance.control.public_ip}:9000"
}
output "k8s_app_url" {
  value = "http://${data.aws_instance.control.public_ip}:30080"
}
output "app_private_ip" {
  value = aws_instance.app.private_ip
}
