---
id: carman
name: Carman
aliases: [la bruja de Béziers]
kind: otro
blood: 25
resolucion: 3
traits:
  Fuerza: 2
  Destreza: 2
  Resistencia: 2
  Inteligencia: 6
  Astucia: 6
  Sigilo: 4
  Conciencia: 5
  Fuerza de Voluntad: 7
track:
  - { Magullado: 0 }
  - { Magullado: 0 }
  - { Lastimado: -1 }
  - { Lesionado: -1 }
  - { Lesionado: -1 }
  - { Herido: -2 }
  - { Malherido: -2 }
  - { Malherido: -2 }
  - { Tullido: -5 }
  - { Tullido: -5 }
  - Muerto: null
powers:
  - name: Lanzar llamarada
    dice: 6
    difficulty: 5-7
    effect: Destreza + Atletismo D7 para restar impactos. Si el neto es 1+ impacto, prende fuego (2x A turno, D8 absorber Fortaleza)
  - name: Invocar serpiente
    effect: Aparece enrollada al jugador. Fuerza + Prestidig. D8 para liberarse.
  - name: Pulso psiquico (melee only)
    dice: 8
    difficulty: 7
    combat: { perSuccess: { wounds: c } }
    effect: Empujar. 1 exito = 1 daño C y propulsar 3m
  - name: Zarpazo de pantera / oso
    dice: 8
    difficulty: 7
    damage:
      type: l
      bonus: 2
    melee: true
companions: [golem-de-madera, serpiente]
---

- 2 acciones por turno

- Lanzar (D5-7): Segun distancia. Menos de 10m D5, 10-20m D6, 20-30m+ D7 etc.
