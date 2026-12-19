---
id: juego-de-nim
title: Juego de Nim
---

## Plot

Uso intended: Amalric propone el juego como manera de vender información a los jugadores. Cada vez que pierden, el jugador que está jugando debe beber un punto de sangre de Amalric.

Pero el juego se puede aprovechar en otras ocasiones, realmente con cualquier personaje que pueda ofrecer info valiosa a los jugadores a cambio de que cada vez que pierdan, deben entregar algo (e.g. dinero).

## Juego

Amalric coloca 5 piedras en la mesa, de la siguiente manera:

```
 I          (1)
            I I         (2)
         I I I I I      (5)
       I I I I I I I    (7)
```

Empieza el jugador. Por turnos, el jugador y Amalric van quitando cualquier número de piedras de una de las filas. El jugador que quita la última piedra gana.

## Solución

Nim sum del juego: Convertir el número de elementos en cada fila a binario y hacer un XOR de todas las filas:

Ejemplo, setup inicial:

- 1 = 001
- 2 = 010
- 5 = 101
- 7 = 111
- XOR = 001

Cualquier movimiento que convierte el XOR en 000 es un movimiento ganador (porque obliga al otro jugador a convertir el XOR en algo diferente a 0). En este setup, el movimiento ganador para el jugador es eliminar 1 palo de cualquier fila (menos la segunda).

## Lista de posiciones ganadoras (XOR = 0)

Si haces una jugada que deja el estado del tablero en una de las siguientes combinaciones, ganas.

| **2 filas** | **3 filas** | **4 filas** |
| --- | --- | --- |
| 1, 1 | 1, 2, 3 | 1, 1, 1, 1 |
| 2, 2 | 1, 4, 5 | 1, 1, N, N |
| 3, 3 | 2, 5, 7 | 1, 2, 4, 7 |
| … | 2, 4, 6 | 1, 2, 5, 6 |
