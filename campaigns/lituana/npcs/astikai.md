---
id: astikai
name: Astikai
kind: garou
tribe: Colmillos Plateados
auspice: Ahroun
rank: "3"
portrait: img-garou-astikai
resolucion: 2
initiativeBonus: 10
traits:
  Fuerza: 5
  Destreza: 4
  Resistencia: 4
  Astucia: 3
  Pelea: 5
  Impulso Primario: 5
  Armas C.C.: 5
  Fuerza de Voluntad: 6
  Rabia: 6
  Gnosis: 1
powers:
  - name: Espíritu de la Refriega
    action: passive
    effect: +10 de iniciativa
  - name: Resistir Dolor
    action: passive
    effect: Ignora penalizaciones por heridas.
weapons:
  - name: Manodoble
    kind: melee
    bonus: 4
    difficulty: 8
forms:
  - name: Crinos
    portrait: img-astikai-crinos
    powers:
      - name: Garras
        traits: [Destreza, Pelea]
        difficulty: 6
        damage:
          type: a
          traits: [Fuerza]
          bonus: 1
---

Miembro del Linaje del Lobo de Hierro
