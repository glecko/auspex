import type { MoonPhase } from '../core/calendar'
import type { Notice, TvPlayerItem, Visibility } from '../core/model'
import type { CreationWarning } from '../../wod_system/src/creation'
import type { Who } from '../../wod_system/src/dice'
import type { Wound } from '../../wod_system/src/health'
import type { CreatureKind, PowerAction } from '../../wod_system/src/model'
import type { PrintType } from '../core/print'
import type { Command, Entry } from '../core/search'

/** Every visible word of the interface. */

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const WOUNDS: Record<Wound, [string, string]> = {
  c: ['contundente', 'contundentes'],
  l: ['letal', 'letales'],
  a: ['agravado', 'agravados'],
}

/** "a, b y c". */
const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`)

/** Why the points of the creation do not fit in the columns of the sheet. */
function columnsWarning({ kind, columns, expected, capped, cap, base }: Extract<CreationWarning, { kind: 'attributes' | 'abilities' }>): string {
  const abilities = kind === 'abilities'
  const why = capped.length === 0 ? '' : abilities
    ? ` Antes de los puntos extra ninguna habilidad pasa de ${cap} (se cambia en Ajustes), así que ${list(capped.map((c) => `${c.trait} ${c.score}`))} ${capped.length === 1 ? 'cuenta' : 'cuentan'} como ${cap}.`
    : ` Por la generación ningún atributo pasa de ${cap}, así que ${list(capped.map((c) => `${c.trait} ${c.score}`))} ${capped.length === 1 ? 'cuenta' : 'cuentan'} como ${cap}.`
  const short = columns.filter((c) => c.points < c.budget)
  return `${abilities ? 'Habilidades' : 'Atributos'}: el reparto de ${list(expected.map(String))} puntos${base ? ` sobre el ${base} gratuito` : ''} no cabe.${why}`
    + ` Quedan ${list(columns.map((c, i) => `${c.title} con ${c.points}${i === 0 ? (c.points === 1 ? ' punto' : ' puntos') : ''}`))},`
    + ` y ${list(short.map((c) => `${c.title} necesitaría ${c.budget}`))}.`
}

/** 4:05, or 1:04:05. */
const duration = (seconds: number) => {
  const total = Math.floor(seconds)
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, String(total % 60).padStart(2, '0')]
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
const AMOUNT = new Intl.NumberFormat('es', { maximumFractionDigits: 1 })

export const es = {
  app: 'Auspex',
  duration,

  back: 'Atrás',
  forward: 'Adelante',
  close: 'Cerrar',
  undone: 'Deshecho',
  redone: 'Rehecho',
  nothingToUndo: 'Nada que deshacer',

  missing: 'Eso ya no está en la campaña',
  plan: {
    kind: 'Tipo', name: 'Nombre', title: 'Título', clan: 'Clan', noClan: 'Sin clan', aliases: 'Alias', notes: 'Notas', generation: 'Generación',
    newNpc: 'NPC nuevo', newPlayer: 'Jugador nuevo', newFight: 'Combate nuevo',
    chooseFight: 'Ningún combate preparado.',
    enemies: (n: number) => plural(n, 'adversario', 'adversarios'),
    allies: (n: number) => plural(n, 'aliado', 'aliados'),
    ally: 'aliado',
    allyHint: 'Lucha del lado de los jugadores',
    noEnemies: 'Nadie todavía. Elige a la derecha quién ataca.', addEnemy: 'Añadir al combate', removeFight: 'Quitar combate',
    forms: 'Formas', addForm: 'Añadir forma', formName: 'Nombre de la forma', formNameAt: (n: number) => `Forma ${n}`, formModifiers: 'Modificadores',
    powerName: 'Nombre del poder', powerDice: 'Dados fijos', powerDifficulty: 'Dificultad', powerEffect: 'Efecto',
    bloodCost: 'Coste de sangre', resolucionCost: 'Coste de resolución', poolCost: (pool: string) => `Coste de ${pool}`,
    createPage: { session: 'Nueva sesión', module: 'Nuevo módulo', place: 'Nuevo lugar', reference: 'Nueva referencia', printable: 'Nuevo imprimible' },
  },

  /** What comes of a prepared fight. */
  simulation: {
    title: 'Simulación',
    targets: 'A quién atacan', targeting: [['apart', 'repartidos'], ['together', 'coordinados']] as const,
    reinforcements: 'Refuerzos', reinforcing: [['without', 'sin refuerzos'], ['with', 'con refuerzos']] as const,
    working: 'Simulando…',
    noEnemies: 'Sin adversarios no hay nada que simular.',
    playersWin: 'Ganan los jugadores', oursWin: 'Ganan los jugadores y sus aliados',
    fall: (n: number) => `Al menos ${plural(n, 'jugador', 'jugadores')} en Letargo`,
    allDead: (allies: boolean) => `Muerte definitiva de todos los jugadores${allies ? ' y aliados' : ''}`,
    chance: (p: number) => (p === 0 ? '0%' : p === 1 ? '100%' : p < 0.005 ? '<1%' : `${Math.min(99, Math.round(p * 100))}%`),
    first: 'A quién atacar primero',
    ours: (allies: boolean) => (allies ? 'Jugadores y aliados' : 'Jugadores'), theirs: 'Adversarios',
    either: (names: string[]) => new Intl.ListFormat('es', { type: 'disjunction' }).format(names),
    thatWay: (ours: boolean, chance: string) => (ours ? `Así ganan el ${chance}` : `Así los jugadores ganan el ${chance}`),
    anyone: 'Da igual a quién',
    undecided: (p: number) => `Sin vencedor tras 60 turnos: ${Math.round(p * 100)}%`,
    sheetless: (names: string[]) => `Sin ficha, no participan: ${names.join(', ')}`,
    unarmed: (names: string[]) => `Sin ataques ni poderes con los que herir: ${names.join(', ')}`,
    missing: (name: string, traits: string[]) => `${name} no tiene ${traits.join(', ')} en su ficha: cuenta como 0`,
    unknown: (name: string, traits: string[]) => `${name} no tiene ${traits.join(', ')} en su ficha: nadie usa los poderes que lo piden`,
    uncounted: 'Qué no se cuenta',
  },

  print: {
    open: 'Imprenta',
    export: 'Exportar para la imprenta',
    state: 'Estado', states: [['pending', 'Pendiente'], ['printed', 'Impreso']] as const,
    types: { letter: 'Carta', poster: 'Cartel', card: 'Tarjeta', map: 'Mapa', sheet: 'Ficha' } satisfies Record<PrintType, string>,
    size: 'Tamaño final', otherSize: 'Otro', width: 'Ancho', height: 'Alto', turn: 'Girar',
    font: 'Letra', installed: 'De este PC', textSize: 'Tamaño de letra',
    missingFont: (name: string) => `${name} no está instalada en este PC: se usará otra.`,
    background: 'Fondo', backgrounds: [['none', 'Blanco'], ['parchment', 'Pergamino'], ['image', 'Imagen']] as const,
    backgroundOf: (title: string) => `Fondo: ${title}`,
    colour: 'Tinta', colours: [['colour', 'Color'], ['mono', 'B/N']] as const,
    sides: 'Caras', sideChoices: [['one', 'Una'], ['two', 'Dos']] as const,
    bleed: 'Sangrado', bleeds: [['no', 'Sin'], ['yes', '3 mm']] as const,
    twoSided: 'a dos caras',
    copies: 'Copias', copyCount: (n: number) => plural(n, 'copia', 'copias'),
    paper: 'Papel', paperHint: 'Lo que quieras pedir: verjurado, 120 g…',
    hint: 'Se imprime el texto, sin su título. Una línea con --- pasa a la cara siguiente.',
    hiddenBack: 'Tiene reverso, pero va a una cara.',
    which: 'Qué incluir', everything: 'Todo lo pendiente',
    nothing: 'No hay nada pendiente de imprimir.',
    already: (n: number) => `Ya impresos, que no se exportan: ${n}.`,
    send: (n: number) => `Exportar ${n}`,
    working: 'Exportando…',
    folder: (what: string) => `Imprenta, ${what}`,
    choose: 'Dónde guardar la carpeta para la imprenta', here: 'Guardar aquí',
    done: (n: number, folder: string) => `${plural(n, 'PDF', 'PDF')} y la hoja de pedido, en ${folder}`,
    trouble: {
      overflow: (title: string) => `${title}: el texto no cabe, ni con la letra más pequeña.`,
      missing: (title: string) => `${title}: falta una imagen.`,
    },
    openFolder: 'Abrir la carpeta', markPrinted: 'Marcar como impresos', failed: 'No se ha podido exportar.',
    cardsTitle: (size: string) => `Tarjetas ${size}`,
    order: {
      file: 'pedido',
      columns: ['Archivo', 'Tamaño final', 'Páginas', 'Tinta', 'Caras', 'Copias', 'Papel'],
      bleed: ', más 3 mm de sangrado por lado',
      cards: (sheet: string, width: number, height: number) => `Hojas ${sheet}, para cortar tarjetas de ${width} × ${height} mm`,
      pages: (n: number) => String(n), colour: 'Color', mono: 'Blanco y negro',
      sides: (two: boolean) => (two ? 'Dos' : 'Una'),
    },
  },

  /** What every editor shares. */
  edit: {
    done: 'Listo',
    add: (name: string) => `Añadir ${name}`,
    take: (name: string) => `Quitar ${name}`,
    formByRules: (changes: string) => `Según las reglas: ${changes}. Lo que pongas aquí lo sustituye.`,
    backToRules: (name: string) => `Dejar ${name} como en las reglas`,
    change: (name: string) => `Cambiar ${name}`,
    remove: (name: string) => `Eliminar ${name}`,
    delete: 'Eliminar',
    removed: (name: string) => `${name}: eliminado`,
    undo: 'Deshacer',
    nameOf: (what: string) => `${what}: nombre`,
    createNamed: (name: string) => `Crear «${name}»`,
    asWritten: 'tal cual',
    noNpcs: 'Todavía no hay NPCs. Escribe un nombre para crear uno.',
    howMany: (name: string) => `Cuántos: ${name}`,
    reinforcementHint: 'No empieza en el combate: queda a mano para añadirlo después',

    portraitOf: (name: string) => `Retrato: ${name}`,
    changePortrait: 'Cambiar el retrato',
    noPortrait: 'Sin retrato',
    filterImages: 'Filtrar por nombre o etiqueta',
    importImage: 'Importar imagen',
    imageHint: 'También puedes pegar una imagen o soltarla aquí.',
    addMedia: 'Añadir archivos',
    mediaHint: 'También puedes pegar o soltar aquí. Con Ctrl o Mayús eliges varias para etiquetarlas a la vez.',
    addLink: 'Canción de YouTube',
    linkHint: 'Dirección del vídeo',
    notALink: 'Eso no es una dirección web',
    notYoutube: 'No es de YouTube: se abre en el navegador.',
    start: 'Empieza en',
    refused: (file: string) => `${file} no es una imagen, un vídeo MP4 ni una canción que Auspex pueda usar`,
    tags: 'Etiquetas',
    addTag: 'Etiqueta',
    someTags: (tags: string[]) => `Solo en algunas: ${tags.join(', ')}`,

    writeHere: 'Escribe aquí.',
    writerHint: 'Con [ enlazas o importas. Pega un enlace de YouTube para añadir la canción, o suelta imágenes y audio en el texto.',
    notesHint: 'Con [ enlazas o importas. Pega un enlace de YouTube para añadir la canción.',
    importHere: 'Importar imagen o canción…',

    maxBlood: 'Sangre máxima',
    addDiscipline: 'Otra',
    alias: 'Alias',
    fullName: 'Nombre completo',
    playedBy: 'Jugador',
    companions: 'Le acompañan',
    addCompanion: 'Añadir',
    formFaith: 'Fe Verdadera en esta forma',
    addAlias: 'Otro nombre',
    onlyYou: 'Solo las ves tú',
    playerNotes: 'Inventario, misión secreta…',
    npcNotes: 'Quién es, qué quiere, qué esconde.',

    inCombat: 'En combate',
    addStats: 'Añadir estadísticas',
    initiativeBonus: 'Extra de iniciativa',
    health: (levels: number) => `Niveles de salud (${levels})`,

    addPower: 'Añadir poder',
    removePower: 'Quitar poder',
    roll: 'Tirada',
    noRoll: 'Sin tirada',
    byTraits: 'Rasgos',
    byDice: 'Dados',
    addTrait: 'Rasgo',
    difficultyHint: '6, o lo que la decida',
    damage: 'Daño',
    noDamage: 'Sin daño',
    bonusDice: 'Dados de más',
  },

  welcome: {
    title: 'Auspex',
    none: 'En esta carpeta todavía no hay ninguna campaña.',
    create: 'Campaña nueva',
    name: 'Nombre de la campaña',
    go: 'Crear',
    firstSession: 'Primera sesión',
  },

  files: {
    failed: 'No se puede guardar',
    failedHint: 'Auspex lo sigue intentando. Comprueba el disco y si otro programa tiene abiertos los archivos.',
    pending: (n: number) => plural(n, 'archivo por revisar', 'archivos por revisar'),
    title: 'Archivos por revisar',
    both: 'Ha cambiado en el disco mientras tú también lo cambiabas. Elige una versión.',
    mine: 'Mi versión',
    disk: 'La del disco',
    keepMine: 'Quedarme con la mía',
    keepDisk: 'Quedarme con la del disco',
    markers: 'Tiene marcas de conflicto de Git. Arréglalo en tu editor; mientras tanto, Auspex no lo toca.',
    duplicate: (other: string) => `Tiene el mismo id que ${other}. Cambia uno de los dos; mientras tanto, Auspex no lo toca.`,
    unreadable: 'No se entiende. Arréglalo en tu editor; mientras tanto, Auspex no lo toca.',
    line: (n: number) => `Línea ${n}.`,
    field: (name: string) => `Campo «${name}».`,
  },

  session: (n: number) => `Sesión ${n}`,
  /** The tag that makes an image or a song belong to a session. */
  sessionTag: (n: number) => `sesión ${n}`,
  kinds: {
    session: 'Sesión', module: 'Módulo', place: 'Lugar', reference: 'Referencia', printable: 'Imprimible', npc: 'NPC', player: 'Jugador',
    image: 'Imagen', song: 'Canción', fight: 'Combate',
  } satisfies Record<Entry['kind'], string>,

  input: {
    placeholder: 'Buscar, tirar o herir',
    index: { session: 'Sesiones', module: 'Módulos', place: 'Lugares', reference: 'Referencia', printable: 'Imprimibles' },
    nothing: 'Nada con ese nombre',
    showOnTv: 'a la tele',
    apply: 'Aplicar',
    pin: 'dejar a la vista',
    command: (c: Command) => {
      const who = c.who ?? 'Todos'
      const what = {
        wound: () => `${c.amount} ${WOUNDS[c.wound!][c.amount === 1 ? 0 : 1]}`,
        heal: () => `cura ${c.amount} ${WOUNDS[c.wound!][c.amount === 1 ? 0 : 1]}`,
        blood: () => `${signed(c.amount)} sangre`,
        resolucion: () => `${signed(c.amount)} resolución`,
        mini: () => `${signed(c.amount)} mini-resolución`,
        xp: () => `${signed(c.amount)} XP`,
      }[c.kind]()
      return { who, what }
    },
  },

  reading: {
    markdown: 'Texto en Markdown',
    links: 'Enlaces',
    textActions: 'Acciones del texto',
    copyHtml: 'Copiar contenido como HTML',
    copiedHtml: 'Contenido copiado con formato',
    copiedWithoutImages: 'Contenido copiado; faltan algunas imágenes',
    copyFailed: 'No se pudo copiar el contenido',
    save: 'Guardar',
    edit: 'Editar',
    write: 'Escribir',
    empty: 'Aquí no hay ningún texto.',
    play: 'Jugar esta sesión',
    played: (n: number) => `Sesión ${n}. Resolución de todos al valor inicial`,
    ongoing: 'En curso',
    playing: 'Sonando',
  },

  notes: {
    title: 'Notas',
    label: 'Notas de la sesión',
    placeholder: 'Lo que pasa en la mesa, en Markdown.',
    script: 'Guion',
    nothing: 'Sin notas de esta sesión.',
  },

  odds: {
    atLeast: (n: number) => plural(n, 'éxito', 'éxitos'),
    limited: 'Limitada',
    unlimited: 'Sin límite',
    everyoneLacks: (trait: string) => `Nadie tiene ${trait}`,
    nobody: 'Nadie puede tirar',
    somebody: 'Alguien',
    who: ({ order, by }: Who) => `Quien tenga ${order === 'most' ? 'más' : 'menos'} ${by ?? 'dados'}`,
    everybody: 'Tiran todos',
    resolucionHint: 'Gastando 1 de resolución antes de tirar',
    harder: 'Subir dificultad',
    easier: 'Bajar dificultad',
  },

  modes: { session: 'Sesión', plan: 'Planificar' },
  screens: {
    scene: 'Escena', players: 'Jugadores', combat: 'Combate', texts: 'Textos', npcs: 'NPCs', media: 'Imagen y música',
    calendar: 'Calendario', fights: 'Combates', statistics: 'Estadísticas',
  },

  statistics: {
    none: 'Todavía no ha habido ningún combate.',
    which: 'De qué combate',
    fight: (n: number, title: string) => `${n}. ${title}`,
    all: 'Toda la campaña',
    total: 'Totales', perTurn: 'Por turno',
    amount: (n: number) => AMOUNT.format(n),
    columns: { time: 'Tiempo de turno', blood: 'Sangre gastada', dealt: 'Daño hecho', taken: 'Daño recibido', kills: 'Kills', letargo: 'Veces en\u00a0letargo' },
    unknown: 'Sin registrar',
    onTv: (perTurn: boolean, all: boolean) => [perTurn ? 'Por turno' : 'Totales', all && 'toda la campaña'].filter(Boolean).join(', '),
    reset: 'Resetear estadísticas',
    resetHint: 'Borrar las estadísticas de toda la campaña',
    wasReset: 'Estadísticas reseteadas',
  },

  find: {
    placeholder: 'Buscar en el texto',
    count: (at: number, of: number) => (of === 0 ? 'Nada' : `${at} de ${of}`),
    previous: 'Anterior',
    next: 'Siguiente',
  },

  tv: {
    toTv: 'A la tele',
    onTv: 'En la tele',
    black: 'En negro',
    nothing: 'Nada',
    connect: 'Conectar la tele',
    disconnect: 'Desconectar la tele',
    off: 'Tele sin conectar',
    blank: 'A negro',
    unblank: 'Volver a mostrar',
    remove: 'Quitar',
    rulePrevious: 'Página anterior en la tele',
    ruleNext: 'Página siguiente en la tele',
    order: 'Orden de turnos',
    unknown: 'Desconocido',
    health: 'Salud',
    blood: 'Sangre',
    resolucion: 'Resolución',
  },

  powerReference: {
    ritual: 'Ritual',
    combination: 'Disciplina combinada',
    level: (n: number) => `Nivel ${n}`,
    read: (name: string) => `Consultar ${name}`,
    requires: 'Requisitos',
    bookText: 'Texto del manual',
    customRules: 'Regla de la casa',
    attack: 'Ataque',
    noText: 'No hay texto de referencia guardado.',
  },

  powerAction: {
    label: 'Acción',
    names: { main: 'Principal', additional: 'Adicional', passive: 'Pasiva', reflex: 'Refleja', ritual: 'Ritual' } satisfies Record<PowerAction, string>,
    hints: {
      main: 'Consume una acción principal', additional: 'Consume una acción adicional', passive: 'Pasiva: siempre activa',
      reflex: 'Refleja: se activa sin gastar ninguna acción, incluso fuera de su turno',
      ritual: 'Ritual: requiere varios turnos',
    } satisfies Record<PowerAction, string>,
  },

  weapon: {
    add: 'Arma',
    name: 'Arma',
    kind: 'Tipo',
    kinds: { brawl: 'Pelea', melee: 'Cuerpo a cuerpo', distance: 'A distancia', thrown: 'Arrojadiza' },
    bonus: 'Daño extra',
    difficulty: 'Dificultad para impactar',
    penetration: 'Penetración',
    reload: 'Turnos de recarga',
    shield: 'Escudo',
    remove: 'Quitar el arma',
  },

  quick: {
    title: 'Jugadores',
    fillBlood: 'Llenar sangre',
    fillBloodHint: 'Todos los jugadores con la sangre al máximo',
    filled: 'Sangre llena',
  },

  music: {
    play: 'Reproducir', pause: 'Pausar', none: 'Sin música', volume: 'Volumen', stop: 'Quitar', openOutside: 'Abrir en el navegador',
    failed: { refused: 'YouTube no deja reproducirla aquí.', offline: 'No hay conexión con YouTube.' },
  },

  scene: {
    filter: 'Filtrar por nombre, etiqueta, personaje o lugar',
    here: 'Esta sesión',
    everywhere: 'Toda la campaña',
    images: 'Imágenes',
    music: 'Música',
    empty: 'Nada con ese filtro',
    together: 'Juntas',
    copyLink: 'Copiar el enlace para un texto',
    copied: 'Enlace copiado',
    chosen: (n: number) => `${n} elegidas`,
    chooseAll: (n: number) => `Elegir las ${n}`,
  },

  npc: {
    powerDifficulty: (difficulty?: number | string) => difficulty === undefined ? '' : typeof difficulty === 'number' ? `D${difficulty}` : `D(${difficulty})`,
    showInCombat: (power: string) => `${power}: mostrar en combate`,
    hideInCombat: (power: string) => `${power}: no mostrar en combate`,
    field: {
      sire: 'Sire', city: 'Gobierna', faith: 'Fe Verdadera', breed: 'Raza', tribe: 'Tribu', auspice: 'Auspicio', rank: 'Rango',
    },
    summon: 'Invocación',
    creature: { cainita: 'Cainita', mortal: 'Mortal', garou: 'Garou', otro: 'Otro' } satisfies Record<CreatureKind, string>,
    generation: (n: number) => `${n}ª generación`,
    sire: (name: string) => `Sire: ${name}`,
    city: (name: string) => `Gobierna ${name}`,
    faith: (n: number) => `Fe Verdadera ${n}`,
    companions: 'Le acompañan',
    mentions: 'Aparece en',
    who: (name: string) => `¿Quién es ${name}?`,
    settled: (name: string) => `Aquí es ${name}`,
    companionOf: 'Acompaña a',
    shield: (n: number) => `escudo ${n}`,
    penetration: (n: number) => `penetración ${n}`,
    reload: (n: number) => `recarga ${plural(n, 'turno', 'turnos')}`,
    stats: 'Estadísticas',
    description: 'Descripción',
    ownForm: 'Natural',
    startingResolucion: 'Resolución inicial',
    filter: 'Filtrar por nombre, clan o alias',
    dice: (n: number) => plural(n, 'dado', 'dados'),
    damage: (dice: number, wound: string) => `Daño: ${plural(dice, 'dado', 'dados')} (${wound.toLowerCase()})`,
    addends: ({ traits, dice, bonus, form, penalty }: { traits: [string, number][]; dice?: number; bonus?: number; form?: number; penalty?: number }) =>
      [
        [...traits.map(([trait, n]) => `${trait} ${n}`), ...(dice === undefined ? [] : [plural(dice, 'dado', 'dados')])].join(' + '),
        bonus && `${signed(bonus)} de bono`, form && `${signed(form)} de la forma`, penalty && `${signed(penalty)} por heridas`,
      ].filter(Boolean).join(', '),
  },

  player: { playedBy: (who: string) => `jugado por ${who}`, xp: 'XP', left: (xp: number) => `${xp < 0 ? signed(xp) : xp} XP`, available: 'XP disponible', none: 'Todavía no hay jugadores.' },

  ledger: {
    title: 'Experiencia',
    given: (session: number, amount: number) => `Sesión ${session}: ${amount === 0 ? 'sin repartir' : `${amount} XP`}`,
    everybody: 'Todos',
    total: 'XP total',
    used: 'XP gastada',
    received: 'Recibidos',
    spent: 'Gastados',
    general: (session: number) => `XP para todos, sesión ${session}`,
    extra: (who: string, session: number) => `XP de más o de menos para ${who}, sesión ${session}`,
    why: 'por qué',
    reasonFor: (who: string, session: number) => `Por qué, ${who}, sesión ${session}`,
    other: 'Otro gasto',
    otherOf: (who: string) => `Otro gasto de ${who}`,
    priceOf: (who: string) => `XP de ese gasto de ${who}`,
    remove: (name: string) => `Quitar ${name}`,
    ungrant: 'Dejar de contarlo como regalo: el nivel se queda y se paga con XP',
  },

  sheet: {
    attributes: 'Atributos',
    abilities: 'Habilidades',
    advantages: 'Ventajas',
    disciplines: 'Disciplinas',
    virtues: 'Virtudes',
    pools: (names: string[]) => names.join(' y '),
    willpower: 'Fuerza de Voluntad',
    powers: 'Poderes',
    learn: 'Otra disciplina',
    grant: 'Regalar un punto',
    grantTo: (name: string) => `Regalar un punto a ${name}`,
    grantHint: 'No gasta XP. En el registro cuenta como recibido lo que habría costado.',
    trait: 'Rasgo',
    comment: 'Comentario',
    give: 'Regalar',
    cancel: 'Cancelar',
    noTrait: 'Ningún rasgo con ese nombre',
    step: (from: number, to: number) => `${from} → ${to}`,
    granted: (trait: string, score: number) => `${trait} ${score}, sin gastar XP`,
    current: 'Actual',
    start: 'Inicial',
    startHint: 'Con lo que empezó, sin coste. Si la corriges, la XP se recalcula.',
    price: (cost: number) => `${signed(-cost)} XP`,
    raise: (trait: string) => `Subir ${trait}`,
    score: (trait: string, n: number) => `${trait}: ${n}`,
    changed: (trait: string, score: number, left: number) =>
      `${trait} ${score}. ${left < 0 ? `Faltan ${-left} XP` : `Quedan ${left} XP`}`,
  },

  creation: {
    title: 'Revisión de la ficha inicial',
    warning: (warning: CreationWarning) => {
      switch (warning.kind) {
        case 'range': return `${warning.trait}: ${warning.score}; debe estar entre ${warning.min} y ${warning.max}.`
        case 'attributes':
        case 'abilities': return columnsWarning(warning)
        case 'disciplines': return `Disciplinas de clan: ${warning.actual} de los ${warning.expected} puntos iniciales.`
        case 'virtues': return `Virtudes: ${warning.actual} de ${warning.expected} puntos iniciales.`
        case 'freebies': return `Los rasgos visibles cuestan al menos ${warning.actual} puntos extra; hay ${warning.expected}.`
        case 'clan': return 'Falta el clan o sus disciplinas iniciales.'
        case 'willpower': return 'La Fuerza de Voluntad no puede ser menor que el Coraje de partida.'
      }
    },
  },

  vitals: {
    wound: { c: 'Contundente', l: 'Letal', a: 'Agravado' } satisfies Record<Wound, string>,
    heal: (w: Wound) => `Curar 1 ${WOUNDS[w][0]}`,
    blood: 'Sangre',
    resolucion: 'Resolución',
    less: 'Quitar 1',
    mini: (count: number, goal: number) => `Mini-resolución: ${count} de ${goal}`,
    miniAward: (name: string, count: number) => `${name} gana ${count} de resolución.`,
    secondAggravated: 'Solo se cura un agravado al día',
    more: 'Añadir 1',
  },

  combat: {
    fortitudeBonus: (n: number) => `(+${n}F)`,
    shieldHint: (n: number) => `Escudo: ${n} dados de defensa`,
    absorptionHint: (stamina: number, fortitude: number) => `Absorción: Resistencia ${stamina}${fortitude > 0 ? ` + Fortaleza ${fortitude}` : ''}`,
    returnForm: 'Volver a la forma natural',
    returnBeforeShifting: 'Vuelve a la forma natural antes de adoptar otra forma',
    shiftFree: 'al instante',
    shiftRoll: (successes: number, difficulty: number) => `${plural(successes, 'éxito', 'éxitos')}, D${difficulty}`,
    shiftHint: (name: string, pool: string, successes: number, difficulty: number) =>
      `Cambiar a ${name}: ${pool}, ${plural(successes, 'éxito', 'éxitos')} a D${difficulty}`,
    shiftFreeHint: (name: string) => `Cambiar a ${name}, su forma de raza: al instante, sin tirada`,
    shiftWithRage: (name: string) => `Cambiar a ${name} al instante con 1 de Rabia`,
    lostTheWolf: 'Sin Rabia ni resolución ha perdido al lobo: solo puede volver a su forma de raza',
    channel: 'Canalizar Rabia',
    channelHint: (dice: number, difficulty: number, lethal: boolean) =>
      `Rabia permanente, ${plural(dice, 'dado', 'dados')} a D${difficulty}. Cada éxito cura un nivel, y entra en frenesí berserker. ` +
      `Sin éxitos, ${lethal ? 'cae inconsciente en su forma de raza' : 'muere'}.`,
    successes: 'Éxitos',
    apply: 'Aplicar',
    wake: 'Despierta',
    wakeHint: (pool: string, difficulty: number) => `Si supera ${pool} a D${difficulty}`,
    round: (n: number) => `Ronda ${n}`,
    turnTime: 'Tiempo de este turno',
    initiative: 'Iniciativa',
    diceHint: 'Escribe el dado de quien quieras. Si lo dejas vacío, lo tira la app.',
    startingForm: (name: string) => `Forma en la que empieza ${name}`,
    die: (name: string) => `Dado de iniciativa: ${name}`,
    dieError: 'Escribe el resultado del dado (un número entero del 1 al 10), no el total.',
    begin: 'Empezar y mostrar en la tele',
    cancel: 'Cancelar',
    next: 'Siguiente turno',
    space: 'Espacio',
    add: 'Añadir',
    addFilter: 'Buscar un NPC',
    reinforcement: 'refuerzo',
    summonedBy: (name: string) => `invocación de ${name}`,
    boost: (name: string) => `Atributos que suben: ${name}`,
    boostCost: {
      success: () => '1 punto por cada éxito de la invocación.',
      blood: (blood: number) => `${blood} de Sangre por punto.`,
      once: (blood: number, most?: number) => (most === undefined ? `${blood} de Sangre por todos los puntos.` : `Hasta ${most} puntos por ${blood} de Sangre.`),
    },
    boosted: (boost: Record<string, number>) => Object.entries(boost).filter(([, n]) => n).map(([trait, n]) => `${trait} ${signed(n)}`).join(', '),
    end: 'Terminar',
    prepared: 'Combates preparados',
    improvise: 'Combate nuevo',
    improviseHint: 'Elige quién ataca.',
    improvised: 'Combate improvisado',
    withdraw: (name: string) => `${name} no participa`,
    acting: 'Le toca a',
    chosen: 'Elegido',
    showHealth: 'Mostrar su salud en la tele',
    hideHealth: 'Ocultar su salud en la tele',
    up: 'Subir',
    down: 'Bajar',
    ignorePenalty: 'Ignorar heridas',
    heedPenalty: 'Contar heridas',
    condition: 'Añadir estado',
    turns: 'turnos',
    turnsLeft: (n: number) => plural(n, 'turno', 'turnos'),
    endCondition: (text: string) => `Quitar ${text}`,
    remove: 'Quitar',
    visibility: {
      1: 'Ausente', 2: 'Desconocido', 3: 'Presente', 4: 'Presente, nombre oculto',
    } satisfies Record<Visibility, string>,
    notice: (n: Notice) => {
      switch (n.kind) {
        case 'frenzy':
          return `${n.name}: frenesí D${n.difficulty}, ${plural(n.successes, 'éxito', 'éxitos')}`
        case 'bloodless':
          return `${n.name}: letargo, sin sangre`
        case 'collapse':
          return `${n.name}: ${n.state.toLowerCase()}`
        case 'channel':
          return `${n.name}: incapacitado. Canalizar Rabia, ${plural(n.dice, 'dado', 'dados')} a D${n.difficulty}`
        case 'channelled':
          return `${n.name} cura ${plural(n.healed, 'nivel', 'niveles')}: frenesí berserker y cicatriz de batalla`
      }
    },
  },

  calendar: {
    startDay: 'Inicio de campaña',
    setStartDay: 'Fijar como inicio',
    saveStartDay: 'Guardar inicio',
    dateFormat: 'AAAA-MM-DD',
    invalidDate: 'Introduce una fecha juliana válida (AAAA-MM-DD).',
    date: (d: { day: number; month: number }, year: number) => `${d.day} de ${MONTHS[d.month - 1]} de ${year}`,
    short: (d: { day: number; month: number }) => `${d.day} de ${MONTHS[d.month - 1]}`,
    month: (month: number, years: number[]) => `${MONTHS[month - 1]} de ${years.join(' / ')}`,
    weekdays: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'],
    previousDay: 'Día anterior',
    nextDay: 'Día siguiente',
    moon: { nueva: 'Luna nueva', creciente: 'Creciente', llena: 'Luna llena', menguante: 'Menguante' } satisfies Record<MoonPhase, string>,
    festivity: 'Festividad',
    yearly: 'Cada año',
    sentence: 'Qué hicieron los jugadores',
    wholeMonth: 'Ver el mes',
    previousMonth: 'Mes anterior',
    nextMonth: 'Mes siguiente',
  },

  settings: {
    rules: 'Reglas',
    limitStartingAbilities: (limit: number) => `Máximo ${limit} en habilidades antes de los puntos extra`,
    title: 'Ajustes',
    players: 'Los jugadores ven en la tele',
    items: {
      health: 'Salud', penalty: 'Penalización por heridas', blood: 'Sangre', resolucion: 'Resolución',
    } satisfies Record<TvPlayerItem, string>,
    always: 'También fuera de combate',
    campaign: 'Cambiar de campaña',
    startingResolucion: 'Resolución al empezar la sesión',
    houseRules: 'Reglas de la casa',
  },

  ruleDocument: {
    powers: 'Reglas de los poderes',
    attacks: 'Ataques',
    faith: 'Fe Verdadera',
    rituals: (name: string) => `Rituales · ${name}`,
    combinations: 'Disciplinas combinadas',
  },

  keys: {
    title: 'Teclado',
    list: [
      ['Ctrl K', 'Buscar, tirar o herir'],
      ['Ctrl F', 'Buscar en el texto de la sesión o el módulo abierto'],
      ['E', 'Al planificar, editar el texto o el NPC'],
      ['Esc', 'Cerrar lo último abierto'],
      ['Alt ← →', 'Atrás y adelante'],
      ['1 … 6', 'Pantallas del menú, en orden (con Ctrl, también mientras se escribe)'],
      ['Tab', 'Siguiente pantalla del menú (con Mayús, la anterior)'],
      ['↑ ↓', 'En el índice de textos, abrir el anterior o el siguiente'],
      ['Ctrl M', 'Sesión o planificar'],
      ['Ctrl N', 'Notas de la sesión: escribir en ellas desde la escena, o leerlas al planificar'],
      ['Ctrl D', 'Calendario'],
      ['T', 'A la tele, la imagen, el retrato o las estadísticas abiertas'],
      ['Ctrl 0', 'Tele a negro'],
      ['Ctrl P', 'Pausar la música'],
      ['Ctrl Z', 'Deshacer'],
      ['Espacio', 'Siguiente turno'],
      ['S', 'Quien actúa gasta 1 de sangre (con Mayús, la recupera)'],
      ['R', 'Quien actúa gasta 1 de resolución (con Mayús, la recupera)'],
      ['↑ ↓', 'En combate, elegir combatiente'],
      ['C L A', 'Herir al elegido (con Mayús, curar)'],
      ['Mayús 1 … 4', 'Ausente, desconocido, presente o sin nombre'],
      ['V', 'Mostrar u ocultar su salud en la tele'],
      ['N', 'Nuevo estado para el elegido, o para quien actúa'],
      ['← →', 'En una ficha, bajar o subir el rasgo'],
    ],
  },
} as const

export { signed }
