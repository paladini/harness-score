# Modelo de pontuação 2

Ative com `--model 2`, ou `"model": 2` em `.harness-score.json`. Ele pergunta se o repositório mostra os meios básicos para conferir uma mudança.

| Pergunta | Sim significa |
| --- | --- |
| Há testes de verdade? | Um jeito reconhecido de rodá-los e um arquivo de teste com um teste dentro |
| O CI roda esses testes? | Uma etapa de CI que roda testes, direto ou por um script, alvo do make ou ferramenta de build |
| O comando de teste está documentado? | Um comando em código no README, CONTRIBUTING, DEVELOPMENT, AGENTS.md ou CLAUDE.md |

O nível é o número de respostas sim, de L0 a L3, em qualquer ordem. "unknown" significa que uma leitura estática não consegue saber, por exemplo quando o CI roda um container. Nesse caso o nível aparece como "at least".

As outras checagens continuam rodando e aparecem como recomendações. Problemas de segurança (credenciais expostas) aparecem como alertas e nunca mudam o nível.

Níveis e notas dos dois modelos não são comparáveis, e o `--diff` se recusa a misturá-los. Não é preciso ter arquivo de instruções.

**O que ele não promete:** nenhum dos dois modelos prevê se um agente de código vai se sair bem. Testamos os dois contra 44.497 commits de agentes em 400 repositórios e não achamos correlação com correções posteriores.
