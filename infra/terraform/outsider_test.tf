# 部外者役の EC2（テストのときだけ作る）。
# アプリの EC2 と同じネットワークに置き、違いは「EC2 用のファイアウォールを付けていない」ことだけにする。
# これで接続できなければ、弾いているのはファイアウォールだと分かる。
#
# 作る：terraform plan -var enable_outsider_test=true
# 消す：そのまま（指定なしで）plan → apply

resource "aws_security_group" "outsider" {
  count = var.enable_outsider_test ? 1 : 0

  name        = "taskboard-outsider"
  description = "TaskBoard: temporary outsider for the access test"
  vpc_id      = data.aws_vpc.default.id
}

resource "aws_vpc_security_group_ingress_rule" "outsider_ssh" {
  count = var.enable_outsider_test ? 1 : 0

  security_group_id = aws_security_group.outsider[0].id
  description       = "SSH from my IP"
  cidr_ipv4         = var.my_ip_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "outsider_all" {
  count = var.enable_outsider_test ? 1 : 0

  security_group_id = aws_security_group.outsider[0].id
  description       = "All outbound"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# 権限（IAM ロール）も付けない。パスワードを読めないことも確かめる
resource "aws_instance" "outsider" {
  count = var.enable_outsider_test ? 1 : 0

  ami                    = nonsensitive(data.aws_ssm_parameter.al2023.value)
  instance_type          = var.instance_type
  key_name               = aws_key_pair.admin.key_name
  subnet_id              = aws_instance.app.subnet_id
  vpc_security_group_ids = [aws_security_group.outsider[0].id]

  associate_public_ip_address          = true
  instance_initiated_shutdown_behavior = "stop"

  # 消し忘れても、60分で停止する
  user_data = <<-EOT
    #!/bin/bash
    shutdown -h +60
  EOT

  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 8
    encrypted   = true
  }

  lifecycle {
    ignore_changes = [ami]
  }

  tags = {
    Name = "taskboard-outsider"
  }
}
