---
id: gargola-2
name: Gargola
aliases: [Gargola Tzimisce]
kind: cainita
clan: Gárgola
generation: 10
sire: Bocek
portrait: img-gargola-acechando-en-la-cripta
traits:
  Fuerza: 2
  Destreza: 2
  Resistencia: 3
  Percepción: 2
  Astucia: 2
  Atletismo: 3
  Pelea: 3
  Vuelo: 3
  Potencia: 2
  Fortaleza: 1
  Conciencia: 1
  Autocontrol: 1
  Coraje: 2
  Fuerza de Voluntad: 3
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
      bonus: 4
    melee: true
    effect: Mitad exitos (rounding up) daño letal, resto daño contundente
hiddenCombatPowers: [Maniobras en vuelo, Vuelo ágil]
---

Version fake (hecha con Vicisitud) creada por Bocek, en la catacumba de Trakai.
