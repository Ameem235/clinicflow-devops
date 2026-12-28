terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

# Credentials come from the IAM role attached to the control server - no keys in code.
provider "aws" {
  region = var.region
  default_tags {
    tags = {
      Project   = "clinicflow"
      ManagedBy = "terraform"
    }
  }
}
