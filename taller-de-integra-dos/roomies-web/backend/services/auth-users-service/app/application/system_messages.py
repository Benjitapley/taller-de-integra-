"""Canal privado del sistema: proyección de resultados, sin notas internas ni respuestas."""
import jwt
from backend.service_runtime.contracts import RuleViolation
from backend.service_runtime.reporting_security import service_key

MAX_ID = 9223372036854775807
AUDIENCE = 'administracion-avisos'


def administration_page(repository, user_id, limit, cursor):
    key = service_key('AUTH_NOTIFICATIONS_CURSOR_SECRET')
    before = None
    if cursor is not None:
        try:
            claims = jwt.decode(cursor, key, algorithms=['HS256'], audience=AUDIENCE)
            if claims['sub'] != str(user_id) or type(claims['id']) is not int or not 0 < claims['id'] <= MAX_ID:
                raise ValueError()
            before = claims['id']
        except (jwt.PyJWTError, ValueError, TypeError, KeyError):
            raise RuleViolation('Cursor inválido.', 422) from None
    rows, unread = repository.administration_messages(user_id, limit + 1, before)
    items = rows[:limit]
    messages = []
    for row in items:
        report = row['referencia_id']
        if row['estado'] == 'Resuelto':
            text = f'Revisamos tu reporte #{report} y lo dimos por resuelto. Gracias por ayudarnos a cuidar la comunidad.'
        else:
            text = f'Revisamos tu reporte #{report} y lo descartamos. El caso quedó cerrado. Gracias por avisarnos.'
        messages.append({'id_mensaje': row['id'], 'id_reporte': report, 'resultado': row['estado'],
                         'texto': text, 'fecha': row['creado_en'], 'leido': row['leido']})
    next_cursor = jwt.encode({'sub':str(user_id),'aud':AUDIENCE,'id':items[-1]['id']}, key, algorithm='HS256') if len(rows)>limit else None
    return {'items':messages, 'siguiente_cursor':next_cursor, 'no_leidos':unread}
