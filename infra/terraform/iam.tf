# EC2 に持たせる権限。ふだんは、アプリ用のデータベースのパスワード1項目を読むことだけを許す。
# アクセスキーをサーバーに置かずに済む。
# 管理者のパスワードは読ませない（アプリが乗っ取られても、管理者として DB に入られないように）。
# DB ユーザーの作り直しなど、管理の作業のときだけ allow_admin_password_read = true にして apply し、
# 終わったら false に戻して apply する

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "app" {
  name               = "taskboard-app-role"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

data "aws_iam_policy_document" "read_db_password" {
  statement {
    actions = ["ssm:GetParameter"]
    resources = concat(
      [aws_ssm_parameter.db_app_password.arn],
      var.allow_admin_password_read ? [aws_ssm_parameter.db_password.arn] : [],
    )
  }
}

resource "aws_iam_role_policy" "read_db_password" {
  name   = "read-db-password"
  role   = aws_iam_role.app.id
  policy = data.aws_iam_policy_document.read_db_password.json
}

resource "aws_iam_instance_profile" "app" {
  name = "taskboard-app-profile"
  role = aws_iam_role.app.name
}
