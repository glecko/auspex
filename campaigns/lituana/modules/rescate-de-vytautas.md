---
id: rescate-de-vytautas
title: Rescate de Vytautas
---






[Ambience](song:song-d8rfvrdks6q)

## Plot

Los jugadores rescatan a Vytautas de las mazmorras del castillo de Vilnius, siguiendo un plan organizado por Anna.

Anna les ha conseguido un plano del castillo.

- Planta 1: [imagen](image:img-castillo-de-vilnius-planta-1), [plano](image:img-castillo-de-vilnius-planta-1-plano)
- Planta 0: [imagen](image:img-castillo-de-vilnius-planta-0), [plano](image:img-castillo-de-vilnius-planta-0-plano)
- Mazmorras (planta −1): [imagen](image:img-castillo-de-vilnius-mazmorras), [plano](image:img-castillo-de-vilnius-mazmorras-plano)

## Plan

Los jugadores deben:

1. Robar la llave que tiene el mayordomo (habitación del mayordomo, planta 0) para abrir la puerta de la habitación del senescal.
2. Robar la llave que tiene el senescal (habitación del senescal, planta 1) para abrir la mazmorra.
3. Liberar a Vytautas (celda premium, planta -1).
   1. La “celda premium” es una habitación lujosa. Está en las mazmorras, pero está pensada para nobles.
4. Salir del castillo con Vytautas.

## Mechanics

#### Status trackers

Trackeamos 2 contadores globales (usar el contador de Temu):

- **Número de turno:** Sube 1 cada turno, cuando llega a 60 sale el sol.
  - Balancing: La ruta óptima, sin espiar son 46 acciones.
- **Nivel de alerta del castillo:** Empieza a 0. Cuanto más alto, más patrullas y más se mueven. Cada habitación que llega a 3 contadores de ruido añade 1 nivel de alerta.

Y para cada habitación trackeamos contadores de ruido (poniendo cubitos en la habitación).

#### Setup

Los jugadores se colocan todos en la entrada.

En cada nivel del castillo se coloca 1 patrulla, cuya posición el master trackea en secreto.

#### Turno de los jugadores

El grupo de jugadores (en conjunto) puede hacer 1 acción por turno de entre las siguientes:

- Espiar una habitación adyacente.
  - (Jugador con más dados) Tirada de Percepción + Alerta D7.
    - 2+ èxitos: Revela si hay una patrulla, o personas durmiendo.
    - 1+ éxitos: Revela, añade 1 nivel de ruido a la habitación orígen.
    - Fallo: No revela nada, añade 1 nivel.
    - Pifia: No revela nada, añade 3 niveles.
- Moverse a una habitación adyacente.
  - (Jugador con menos dados) Tirada de Destreza + Sigilo D8. Fallo = añade 1 contador de ruido a la habitación destino. Pifia = añade 3.
- Abrir cerradura con llave
  - Añade 1 contador de ruido a la habitación origen.
- Robar llave a persona durmiente
  - (Jugador que quiera) Destreza + Sigilo + Prestidigitación D8.
    - Pifia: La persona se despierta, no robas la llave, 3 contadores de ruido.
    - 0 éxitos: La persona se despierta, no robas la llave, 1 contador de ruido.
    - 1 éxito: Robas la llave, la persona se despierta, 1 contador de ruido.
    - 2+ éxitos: Robas la llave sin despertar a la persona.
  - Si una persona se despierta, otros jugadores en la habitación tiran iniciativa contra el NPC (D10 + 5). Todos los lo superen pueden usar su turno para atacar a la persona (melee, disciplinas etc.). Si hacen 5+ damage, matan al NPC antes de que grite, añadiendo 2 cubos de ruido a la habitación.
  - Si la persona no muere este turno, el nivel de ruido de la habitación subirá a 3 automáticamente y el nivel de alerta del castillo sube 2 niveles (1 por los 3 contadores, 1 extra por la persona que grita).

#### Turno del castillo

Inicio: Spawnean patrullas hasta que haya tantas como nivel de alerta del castillo (sin contar las 1 de base de cada nivel).

Todas las patrullas se mueven hacia la habitación más cercana que tenga al menos 3 contadores de ruido. Si no hay, a la más cercana con 2 contadores de ruido etc. Si no hay ruido en su nivel, no se mueven. Cuando una patrulla entra en una habitación, elimina todos sus contadores de ruido.

Si los guardias y los jugadores están en la misma habitación al final del turno del castillo (sea por movimiento de guardias o de jugadores), entramos en combate normal. Nivel de ruido de la habitación sube a 3 automáticamente. Al principio de cada turno del combate (primero incluido), sube 1 el nivel de alerta del castillo.

#### Fase final

Si no hay ninguna habitación con 2+ contadores de ruido, baja 1 nivel de alerta el castillo.
