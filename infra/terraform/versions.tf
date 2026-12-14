terraform {
  # 1.11 以上：パスワードを記録（state）に残さない「書き込み専用」の引数を使うため
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    # データベースのパスワードを自動で作るための、HashiCorp 公式の部品
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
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
