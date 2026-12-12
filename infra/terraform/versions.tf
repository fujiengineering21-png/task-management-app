terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = var.region

  # 作るもの全部に同じ目印を付ける（画面や料金の一覧で見分けるため）
  default_tags {
    tags = {
      Project   = "taskboard"
      ManagedBy = "terraform"
    }
  }
}
