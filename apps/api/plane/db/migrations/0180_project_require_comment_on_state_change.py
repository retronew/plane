from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0179_project_milestone_color"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="require_comment_on_state_change",
            field=models.BooleanField(default=False),
        ),
    ]
