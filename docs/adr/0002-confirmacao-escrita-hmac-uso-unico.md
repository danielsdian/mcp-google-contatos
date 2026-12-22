# 0002 - Confirmação de escrita HMAC de uso único

## Status

Aceita.

## Contexto

Uma ferramenta que recebe o corpo diretamente pode gravar um conteúdo diferente do mostrado ao usuário.

## Decisão

A primeira chamada cria uma prévia e um `idPrevia` assinado com HMAC-SHA256. A confirmação exige `confirmar=true`, o mesmo `idPrevia`, validade curta e uso único. Auditoria registra somente IDs, códigos e hashes.

## Consequências

Argumentos ou registros alterados invalidam a prévia. Operações financeiras exigem também configuração explícita e respeitam teto de valor.
