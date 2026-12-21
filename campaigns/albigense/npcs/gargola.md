---
id: gargola
name: Gárgola
kind: cainita
generation: 10
portrait: img-tremere-gargoyle
blood: 13
resolucion: 1
traits:
  Fuerza: 2
  Destreza: 2
  Resistencia: 3
  Percepción: 2
  Inteligencia: 0
  Astucia: 2
  Alerta: 3
  Pelea: 3
  Vuelo: 2
  Fortaleza: 1
  Potencia: 1
  Fuerza de Voluntad: 1
weapons:
  - name: Garrazo
    kind: brawl
    type: l
    difficulty: 7
powers:
  - name: Agarrar y llevarse volando
    traits: [Destreza, Pelea]
    difficulty: 8
    effect: |-
      Jugador puede intentar zafarse cada turno, Fuerza + Pelea (D7). Necesita tantos impactos como exitos ha tenido el agarre inicial
      Daño de caida (- tirada de Atletismo + Resistencia D7 para el aterrizaje):
      (1T --> 4C)
      (2T --> 9C)
      (3T --> 16C)
      (4T --> 25C)
      (5T --> 36C)
  - name: Garrazo en picado
    traits: [Destreza, Pelea, Celeridad]
    difficulty: 8
    damage:
      type: l
      traits: [Fuerza, Potencia]
      bonus: 3
    melee: true
    effect: Mitad exitos (rounding up) daño letal, resto daño contundente
---

