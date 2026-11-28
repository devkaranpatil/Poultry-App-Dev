#!/usr/bin/env bash
# The only command GitHub Actions' deploy key may run on the server. Its line in ~/.ssh/authorized_keys is
#
#   command="bash /opt/poultry/deploy/oracle/ssh-deploy.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ssh-ed25519 AAAA... github-actions-deploy
#
# so whatever the client asks for arrives in SSH_ORIGINAL_COMMAND, and only these two forms are accepted:
#   deploy <40-character commit sha>
#   rollback
set -euo pipefail
request="${SSH_ORIGINAL_COMMAND:-}"
if [[ "$request" =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  exec bash /opt/poultry/deploy/oracle/update.sh "${BASH_REMATCH[1]}"
elif [ "$request" = "rollback" ]; then
  exec bash /opt/poultry/deploy/oracle/update.sh --rollback
fi
echo "Refused: only 'deploy <sha>' and 'rollback' are allowed" >&2
exit 2
