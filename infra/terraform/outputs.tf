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
