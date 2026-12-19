---
id: sluagh
name: Sluagh
kind: otro
portrait: img-sluagh
initiativeBonus: 2
traits:
  Fuerza: 3
  Destreza: 3
  Resistencia: 1
  Percepción: 2
  Inteligencia: 3
  Astucia: 2
  Alerta: 3
  Pelea: 2
  Vuelo: 2
  Celeridad: 2
  Fuerza de Voluntad: 2
track:
  - { Magullado: 0 }
  - { Lastimado: -1 }
  - { Herido: -2 }
  - { Tullido: -5 }
  - Muerto: null
weapons:
  - name: Garrazo (D8 impactar si al vuelo)
    kind: brawl
    type: l
    difficulty: 7
    effect: "Daño (al vuelo) (L): 5 dados. Celeridad les permite hacer 2x turno"
powers:
  - name: Vuelo
    action: passive
    effect: "Puede volar. Lo usan para pegar un garrazo a toda velocidad y volver a volar a lo alto de un arbol."
---

