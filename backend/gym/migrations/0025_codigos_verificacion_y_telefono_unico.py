"""Teléfono único (para iniciar sesión con él) y códigos de verificación.

``telefono_normalizado`` guarda solo los dígitos. Si ya existen cuentas con el
mismo teléfono, solo la más antigua lo conserva para iniciar sesión; las demás
mantienen su teléfono visible y deberán cambiarlo la próxima vez que se editen.
"""

import django.db.models.deletion
from django.db import migrations, models


def llenar_telefonos(apps, schema_editor):
    Usuario = apps.get_model("gym", "Usuario")
    vistos = set()
    for usuario in Usuario.objects.filter(deleted_at__isnull=True).exclude(telefono__isnull=True).order_by("pk"):
        digitos = "".join(caracter for caracter in usuario.telefono if caracter.isdigit()) or None
        if not digitos or digitos in vistos:
            continue
        vistos.add(digitos)
        Usuario.objects.filter(pk=usuario.pk).update(telefono_normalizado=digitos)


class Migration(migrations.Migration):

    dependencies = [
        ('gym', '0024_tipos_de_cliente_y_reinicio_de_permisos'),
    ]

    operations = [
        migrations.AddField(
            model_name='usuario',
            name='telefono_normalizado',
            field=models.CharField(blank=True, editable=False, max_length=30, null=True),
        ),
        migrations.RunPython(llenar_telefonos, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='usuario',
            name='telefono_normalizado',
            field=models.CharField(blank=True, editable=False, max_length=30, null=True, unique=True),
        ),
        migrations.AddField(
            model_name='usuario',
            name='telefono_verificado_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name='CodigoVerificacion',
            fields=[
                ('id', models.BigAutoField(primary_key=True, serialize=False)),
                ('proposito', models.CharField(choices=[('recuperar_contrasena', 'Recuperar contraseña'), ('verificar_telefono', 'Verificar teléfono')], max_length=30)),
                ('codigo_hash', models.CharField(max_length=64)),
                ('destino', models.CharField(max_length=191)),
                ('intentos', models.PositiveSmallIntegerField(default=0)),
                ('expira_at', models.DateTimeField()),
                ('usado_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('usuario', models.ForeignKey(db_column='usuario_id', on_delete=django.db.models.deletion.CASCADE, related_name='codigos_verificacion', to='gym.usuario')),
            ],
            options={
                'db_table': 'codigos_verificacion',
                'ordering': ['-created_at', '-id'],
                'indexes': [models.Index(fields=['usuario', 'proposito', 'usado_at'], name='idx_codigo_usuario_fin')],
            },
        ),
    ]
