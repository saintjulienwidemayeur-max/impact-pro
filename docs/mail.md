# Messagerie (boîte e-mail de l'admin)

Brevo envoie et reçoit (HTTPS, aucun serveur mail à gérer) ; les messages sont conservés dans Postgres (`MailMessage`).
Page : `/admin/messagerie`. Même principe que la boîte « TOP Mail ».

## Variables du service
| Variable | Rôle |
|---|---|
| `BREVO_API_KEY` | clé API Brevo (secret) |
| `MAIL_DOMAIN` | `impactproonline.com` |
| `MAIL_INBOUND_TOKEN` | texte secret (≥ 24 caractères) de l'URL du webhook |
| `MAIL_INBOUND_DOMAIN` | optionnel, défaut `reply.<MAIL_DOMAIN>` |
| `MAIL_FROM_NAME` | optionnel, défaut `Impact Pro` |

## Mise en place
1. Brevo → Senders, Domains : ajouter et authentifier `impactproonline.com` (enregistrements DNS donnés par Brevo), puis l'expéditeur `contact@impactproonline.com`.
2. DNS : deux `MX` sur le sous-domaine `reply` : `inbound1.sendinblue.com` (10) et `inbound2.sendinblue.com` (20). Ne pas toucher aux MX du domaine principal.
3. Créer le webhook (une fois, avec sa propre clé) :
```bash
curl -X POST https://api.brevo.com/v3/webhooks -H "api-key: $BREVO_API_KEY" -H "content-type: application/json" \
  -d '{"type":"inbound","events":["inboundEmailProcessed"],"domain":"reply.impactproonline.com","url":"https://impact-pro.onrender.com/api/v1/mail/webhooks/brevo?token=MAIL_INBOUND_TOKEN"}'
```
4. Test : envoyer un e-mail à `contact@reply.impactproonline.com`, répondre depuis l'admin, répondre à la réponse.

Pour recevoir aussi ce qui est écrit à `contact@impactproonline.com`, transférer cette adresse vers `contact@reply.impactproonline.com` chez le registraire.

## Limites
- Instance gratuite : elle dort ; Brevo réessaie le webhook, un message peut arriver avec du retard.
- Pièces jointes : 10 Mo par fichier, gardées dans la base.
- Pas encore : notifications push et application installable (présentes dans TOP Mail).
