# RDS（PostgreSQL）と、その付き物。
# 守りは重ねる：公開 IP なし・外への道がないサブネット・EC2 からだけ許すファイアウォール・暗号化。

locals {
  db_name               = "taskboard"
  db_username           = "taskboard_admin"
  db_azs                = ["${var.region}a", "${var.region}c"] # RDS は2か所以上のサブネットが必要
  db_password_parameter = "/taskboard/db/master-password"

  # アプリ専用のユーザー（管理者は使わない）。作るのは RDS の中（infra/deploy 側の手順）
  db_app_username           = "taskboard_app"
  db_app_password_parameter = "/taskboard/db/app-password"
}

# --- ネットワーク ---

# データベース専用のサブネット。下の経路表にはインターネットへの出口がない
resource "aws_subnet" "db" {
  count = length(local.db_azs)

  vpc_id                  = data.aws_vpc.default.id
  cidr_block              = cidrsubnet(data.aws_vpc.default.cidr_block, 8, 128 + count.index)
  availability_zone       = local.db_azs[count.index]
  map_public_ip_on_launch = false

  tags = {
    Name = "taskboard-db-private-${count.index + 1}"
  }
}

# 経路を1つも足さない経路表（VPC の中だけで通信できる）
resource "aws_route_table" "db" {
  vpc_id = data.aws_vpc.default.id

  tags = {
    Name = "taskboard-db-private"
  }
}

resource "aws_route_table_association" "db" {
  count = length(local.db_azs)

  subnet_id      = aws_subnet.db[count.index].id
  route_table_id = aws_route_table.db.id
}

resource "aws_db_subnet_group" "main" {
  name        = "taskboard-db"
  description = "TaskBoard: private subnets for the database"
  subnet_ids  = aws_subnet.db[*].id
}

# --- ファイアウォール ---

# 外へ出る決まりは作らない（データベースから通信を始める必要がないため）
resource "aws_security_group" "db" {
  name        = "taskboard-db"
  description = "TaskBoard: PostgreSQL from the app server only"
  vpc_id      = data.aws_vpc.default.id
}

# 入れるのは、EC2 のファイアウォールを付けたサーバーからの 5432 番だけ。IP の指定はしない
resource "aws_vpc_security_group_ingress_rule" "db_from_app" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.app.id
  description                  = "PostgreSQL from the app server"
  from_port                    = 5432
  to_port                      = 5432
  ip_protocol                  = "tcp"
}

# --- パスワード ---

# 自動で作る。ephemeral は、記録（state）にも plan にも残らない
ephemeral "random_password" "db" {
  length  = 32
  special = false # RDS で使えない記号があるので、英数字だけにして長くする
}

# EC2 が読み出せるように、暗号化して保存する（パラメータストアの標準は無料）
resource "aws_ssm_parameter" "db_password" {
  name        = local.db_password_parameter
  description = "TaskBoard RDS master password"
  type        = "SecureString"

  # _wo（書き込み専用）の値は、記録（state）に残らない
  value_wo         = ephemeral.random_password.db.result
  value_wo_version = var.db_password_version
}

# RDS に渡す値は、保存した項目から読み直す。
# 自動で作る値は実行のたびに変わるので、直接渡すと、片方だけ書き込んだとき（RDS の作成失敗や作り直し）にずれる
ephemeral "aws_ssm_parameter" "db_password" {
  arn = aws_ssm_parameter.db_password.arn
}

# アプリ専用ユーザーのパスワード。管理者のものと同じやり方で、自動で作り、記録（state）に残さない。
# RDS の中のユーザーに設定するのは、サーバーの中で、この項目から読んだ値（手順は別）
ephemeral "random_password" "db_app" {
  length  = 32
  special = false
}

resource "aws_ssm_parameter" "db_app_password" {
  name        = local.db_app_password_parameter
  description = "TaskBoard app DB user password"
  type        = "SecureString"

  value_wo         = ephemeral.random_password.db_app.result
  value_wo_version = var.db_app_password_version
}

# --- データベース本体 ---

resource "aws_db_instance" "main" {
  identifier     = "taskboard-db"
  engine         = "postgres"
  engine_version = "17" # 手元の開発（Docker）と同じ系統
  instance_class = var.db_instance_class

  # ディスクは最小の 20GB。自動では増やさない（料金が勝手に増えないように）
  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name             = local.db_name
  username            = local.db_username
  password_wo         = ephemeral.aws_ssm_parameter.db_password.value
  password_wo_version = aws_ssm_parameter.db_password.value_wo_version

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  ca_cert_identifier     = "rds-ca-rsa2048-g1"
  # 暗号化なしの接続の拒否は、PostgreSQL 17 の初期設定（rds.force_ssl=1）のまま使う

  # 料金を増やさない設定
  multi_az                     = false
  monitoring_interval          = 0
  performance_insights_enabled = false
  engine_lifecycle_support     = "open-source-rds-extended-support-disabled"

  backup_retention_period    = 1
  auto_minor_version_upgrade = true
  apply_immediately          = true

  # 学習用でデータがないので、すぐ削除できるようにする。本番では逆にする
  skip_final_snapshot = true
  deletion_protection = false
}
