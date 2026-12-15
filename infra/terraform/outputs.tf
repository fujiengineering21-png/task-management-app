# apply のあとに表示する情報。
# IP は停止して起動すると変わる。そのときは AWS の画面か CLI で調べ直す
output "instance_id" {
  description = "EC2 の番号（停止・起動に使う）"
  value       = aws_instance.app.id
}

output "public_ip" {
  description = "公開の IP"
  value       = aws_instance.app.public_ip
}

output "app_url" {
  description = "ブラウザで開く住所"
  value       = "http://${aws_instance.app.public_ip}/"
}

output "ssh_command" {
  description = "SSH で入るコマンド"
  value       = "ssh -i ~/.ssh/taskboard-aws ec2-user@${aws_instance.app.public_ip}"
}

output "db_endpoint" {
  description = "RDS のホスト名（VPC の中からだけ使える）"
  value       = aws_db_instance.main.address
}

# 次の段階でアプリに渡す接続先。verify-full は、暗号化に加えて相手が本物の RDS かも確かめる
output "jdbc_url" {
  description = "Spring Boot の SPRING_DATASOURCE_URL に使う値（パスワードは入っていない）"
  value       = "jdbc:postgresql://${aws_db_instance.main.address}:5432/${local.db_name}?sslmode=verify-full&sslrootcert=/etc/pki/rds/${var.region}-bundle.pem"
}

output "db_app_username" {
  description = "アプリ専用の DB ユーザー名（パスワードは入っていない）"
  value       = local.db_app_username
}

output "outsider_public_ip" {
  description = "部外者役の公開の IP（作っていないときは空）"
  value       = one(aws_instance.outsider[*].public_ip)
}
