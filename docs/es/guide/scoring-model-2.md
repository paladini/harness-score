# Modelo de puntuación 2

Actívalo con `--model 2`, o `"model": 2` en `.harness-score.json`. Pregunta si el repositorio muestra los medios básicos para comprobar un cambio.

| Pregunta | Sí significa |
| --- | --- |
| ¿Hay tests de verdad? | Una forma reconocida de ejecutarlos y un archivo de test con un test dentro |
| ¿El CI los ejecuta? | Un paso de CI que ejecuta tests, directamente o mediante un script, objetivo de make o herramienta de build |
| ¿Está documentado el comando de test? | Un comando en código en README, CONTRIBUTING, DEVELOPMENT, AGENTS.md o CLAUDE.md |

El nivel es el número de respuestas sí, de L0 a L3, en cualquier orden. "unknown" significa que una lectura estática no puede saberlo, por ejemplo cuando el CI ejecuta un contenedor. Entonces el nivel dice "at least".

Las demás comprobaciones siguen ejecutándose y aparecen como recomendaciones. Los problemas de seguridad (credenciales expuestas) aparecen como alertas y nunca cambian el nivel.

Los niveles y puntuaciones de los dos modelos no son comparables, y `--diff` se niega a mezclarlos. No hace falta un archivo de instrucciones.

**Lo que no promete:** ninguno de los dos modelos predice qué tan bien lo hará un agente de código. Probamos ambos con 44.497 commits de agentes en 400 repositorios y no encontramos correlación con correcciones posteriores.
