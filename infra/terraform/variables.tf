# 地域を変えるときは、この変数のほかに、次の場所に直接書いてある ap-northeast-1 も合わせる
# （スクリプトは、環境変数 AWS_REGION か引数で上書きもできる）：
#   infra/deploy/server-setup.sh・infra/deploy/create-app-db-user.sh … AWS_REGION の初期値
#   infra/db-connect-test.sh … 3つ目の引数（リージョン）の初期値
#   backend/src/main/resources/application-production.yml.example … RDS の証明書のファイル名
#   （user_data.sh は、この変数を受け取るので合わせなくてよい）
variable "region" {
  description = "作る場所（東京）"
  type        = string
  default     = "ap-northeast-1"
}

variable "instance_type" {
  description = "EC2 の大きさ"
  type        = string
  default     = "t3.micro"
}

variable "my_ip_cidr" {
  description = "22番と80番を開ける、自分の IP（例：203.0.113.10/32）。terraform.tfvars に書く"
  type        = string

  # 間違って広い範囲（0.0.0.0/0 など）を開けないように、1つの IP（/32）だけを許す
  validation {
    condition     = can(cidrhost(var.my_ip_cidr, 0)) && endswith(var.my_ip_cidr, "/32")
    error_message = "自分の IP を1つだけ、/32 を付けて指定してください。"
  }
}

variable "public_key_path" {
  description = "SSH の公開鍵（.pub）の場所。秘密の鍵は指定しない"
  type        = string
  default     = "~/.ssh/taskboard-aws.pub"

  validation {
    condition     = endswith(var.public_key_path, ".pub")
    error_message = "公開鍵（末尾が .pub のファイル）を指定してください。"
  }
}

variable "volume_size_gb" {
  description = "サーバーのディスクの大きさ（GB）"
  type        = number
  default     = 12
}

variable "auto_stop_minutes" {
  description = "起動してから自動で停止するまでの分（消し忘れ対策）"
  type        = number
  default     = 180
}

variable "db_instance_class" {
  description = "RDS の大きさ"
  type        = string
  default     = "db.t4g.micro"
}

variable "db_password_version" {
  description = "データベースのパスワードを作り直したいときに、1 増やす"
  type        = number
  default     = 1
}

variable "db_app_password_version" {
  description = "アプリ用ユーザーのパスワードを作り直したいときに、1 増やす"
  type        = number
  default     = 1
}

variable "allow_admin_password_read" {
  description = "EC2 に管理者のパスワードを読ませるか。DB ユーザーの作り直しなど、管理の作業のときだけ true にする"
  type        = bool
  default     = false
}

variable "enable_outsider_test" {
  description = "部外者役の EC2 を作るか。接続テストのときだけ true にする"
  type        = bool
  default     = false
}
