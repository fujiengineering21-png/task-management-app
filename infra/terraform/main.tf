# EC2（ウェブサーバー）と、その付き物（ファイアウォール・SSH の公開鍵）。
# データベースは rds.tf、EC2 の権限は iam.tf。
# ロードバランサー・NAT ゲートウェイ・固定 IP は作らない。

# Amazon Linux 2023 の最新のイメージ番号を、AWS の公開の一覧から読む
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

# 最初から用意されているネットワーク（既定の VPC）を使う。新しくは作らない
data "aws_vpc" "default" {
  default = true
}

# SSH の公開鍵を登録する。秘密の鍵は自分の PC に置いたまま
resource "aws_key_pair" "admin" {
  key_name   = "taskboard-admin"
  public_key = file(pathexpand(var.public_key_path))
}

# ファイアウォール。説明の文は AWS の決まりで英数字だけ
resource "aws_security_group" "app" {
  name        = "taskboard-app"
  description = "TaskBoard: SSH and HTTP from my IP only"
  vpc_id      = data.aws_vpc.default.id
}

resource "aws_vpc_security_group_ingress_rule" "ssh" {
  security_group_id = aws_security_group.app.id
  description       = "SSH from my IP"
  cidr_ipv4         = var.my_ip_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "http" {
  security_group_id = aws_security_group.app.id
  description       = "HTTP from my IP"
  cidr_ipv4         = var.my_ip_cidr
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

# 外へ出る通信は許可する（ソフトのダウンロードに必要）
resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.app.id
  description       = "All outbound"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_instance" "app" {
  ami                    = nonsensitive(data.aws_ssm_parameter.al2023.value)
  instance_type          = var.instance_type
  key_name               = aws_key_pair.admin.key_name
  vpc_security_group_ids = [aws_security_group.app.id]
  # データベースのパスワードを読むための権限（iam.tf）
  iam_instance_profile = aws_iam_instance_profile.app.name

  associate_public_ip_address = true
  # サーバーの中で shutdown したら、削除ではなく停止にする
  instance_initiated_shutdown_behavior = "stop"

  # 最初の起動で1回だけ動く準備（ソフトのインストールと自動停止）
  user_data = templatefile("${path.module}/user_data.sh", {
    auto_stop_minutes = var.auto_stop_minutes
    region            = var.region
  })

  # CPU を使い切っても遅くしない設定（超えた分は少額の追加料金）
  credit_specification {
    cpu_credits = "unlimited"
  }

  # サーバーの情報を読む仕組みは、合言葉（トークン）が必要な新しい方式だけにする
  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = var.volume_size_gb
    encrypted   = true
  }

  # 新しいイメージが出ても、サーバーを作り直さない（中のデータが消えるため）
  lifecycle {
    ignore_changes = [ami]
  }

  tags = {
    Name = "taskboard-app"
  }
}
