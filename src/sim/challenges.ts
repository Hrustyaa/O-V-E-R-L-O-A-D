import { parts, presets } from '../content'
import type { Input, MatchConfig, ReplayFrame, RobotBlueprint, V } from '../shared'
import { analyze, connections } from '../workshop/graph'

interface Challenge {
  id: number
  ru: string
  en: string
  goal: [string, string]
  hint: [string, string]
  preset: number
}

export const challenges: Challenge[] = [
  {
    id: 1,
    preset: 0,
    ru: 'Разгон',
    en: 'Acceleration',
    goal: [
      'Разгоните RAMPART и BASTION по прямой. Стенд ограничит тягу до 240 Н.',
      'Drive RAMPART and BASTION straight ahead. The rig caps traction at 240 N.',
    ],
    hint: [
      'При той же силе ускорение a = F/m падает с ростом массы. Допуск на сопротивление 18%.',
      'For constant force, a = F/m falls as mass rises. Allow 18% for resistance.',
    ],
  },
  {
    id: 2,
    preset: 0,
    ru: 'Столкновение',
    en: 'Collision',
    goal: [
      'Столкнитесь с манекеном. Нужен импульс удара от 80 Н·с и потеря скорости от 1 м/с.',
      'Hit the dummy. Reach 80 N·s of impulse and lose at least 1 m/s on impact.',
    ],
    hint: [
      'Сравните p = mv до и после. Энергия движения переходит в тепло, деформацию и движение цели.',
      'Compare p = mv before and after. Motion transfers to the target, heat and deformation.',
    ],
  },
  {
    id: 3,
    preset: 2,
    ru: 'Цена скорости',
    en: 'Cost of speed',
    goal: [
      'Разгонитесь без удара с 3 до 7 м/с. Сравните энергию на двух отметках.',
      'Accelerate from 3 to 7 m/s without an impact. Compare energy at both marks.',
    ],
    hint: [
      'E = mv²/2. Удвоение скорости даёт вчетверо больше кинетической энергии, урон зависит и от контакта.',
      'E = mv²/2. Double speed gives four times the kinetic energy. Damage also depends on contact.',
    ],
  },
  {
    id: 4,
    preset: 0,
    ru: 'Центр масс',
    en: 'Centre of mass',
    goal: [
      'Сдвиньте верхний груз к оси или смените сборку. Пройдите трамплин и приземлитесь за Z = −4 м.',
      'Centre the ballast or switch build. Clear the ramp and land beyond Z = −4 m.',
    ],
    hint: [
      'Чем ближе проекция центра масс к краю опоры, тем легче опрокинуть машину. Смещение по X до 6 см.',
      'A centre of mass near the support edge makes tipping easier. Stay within 6 cm of the centreline.',
    ],
  },
  {
    id: 5,
    preset: 7,
    ru: 'Плечо силы',
    en: 'Leverage',
    goal: [
      'Приподнимите груз на 8 см с JACK и VAULT. Сравните два плеча при лимите 760 Н·м.',
      'Lift the load 8 cm with JACK and VAULT. Compare two arm lengths under a 760 N·m cap.',
    ],
    hint: [
      'Подъедьте медленно и включите привод рядом с грузом. Момент равен силе, умноженной на перпендикулярное плечо.',
      'Approach slowly and actuate beside the load. Torque equals force times perpendicular distance.',
    ],
  },
  {
    id: 6,
    preset: 0,
    ru: 'Момент инерции',
    en: 'Rotational inertia',
    goal: [
      'Поверните на месте. Сдвиньте оба груза с X = ±0,25 на ±0,5 м в гараже и повторите.',
      'Turn on the spot. Move both weights from X = ±0.25 to ±0.5 m in the garage and repeat.',
    ],
    hint: [
      'Одинаковая масса вдали от оси повышает I. Стенд ограничивает тягу до 340 Н. Сравнение через 0,3 с.',
      'Moving mass out increases I. The rig caps drive force at 340 N. Compare after 0.3 s.',
    ],
  },
  {
    id: 7,
    preset: 8,
    ru: 'Сцепление',
    en: 'Grip',
    goal: [
      'Пересеките лёд, остановитесь за Z = −6 м. Пробуксовка не должна длиться более 3 с.',
      'Cross the ice and stop beyond Z = −6 m. Keep wheelspin below 3 seconds.',
    ],
    hint: [
      'Предел тяги задаёт μN. Отпускайте газ на льду, тормозите на шершавых участках.',
      'Traction is limited by μN. Coast on the ice and brake on grippy patches.',
    ],
  },
  {
    id: 8,
    preset: 6,
    ru: 'Флиппер',
    en: 'Flip test',
    goal: [
      'Включите флиппер у манекена. Опрокиньте его на 80° за 90 кДж.',
      'Fire the flipper near the dummy. Tip it by 80° using at most 90 kJ.',
    ],
    hint: [
      'Подхватите цель снизу. Ранний ход поднимет привод впустую.',
      'Catch the target from below. Activating too soon wastes travel.',
    ],
  },
  {
    id: 9,
    preset: 1,
    ru: 'Энергия и тепло',
    en: 'Heat budget',
    goal: [
      'Держите ротор выше 180 об/мин 6 секунд подряд и проедьте 4 м. Оставайтесь ниже 70 °C.',
      'Hold 180 rpm for six seconds and travel four metres. Stay below 70 °C.',
    ],
    hint: [
      'Разгон требует мощности. Сначала раскрутите ротор, затем двигайтесь. Охлаждение отводит тепло.',
      'Spin up first, then drive. Acceleration consumes power and the heat sink removes heat.',
    ],
  },
  {
    id: 10,
    preset: 10,
    ru: 'Баланс тяги',
    en: 'Hover trim',
    goal: [
      'Замените несбалансированную машину на KITE или исправьте тягу. Зависните на высоте 1–5 м на 2 с.',
      'Switch to KITE or correct the imbalance. Hover at 1–5 m for two seconds.',
    ],
    hint: [
      'Отпустите подъём после взлёта. Тяга должна компенсировать вес и не создавать суммарный момент.',
      'Release lift after take-off. Thrust must balance weight and create no net moment.',
    ],
  },
  {
    id: 11,
    preset: 8,
    ru: 'Поперечный ветер',
    en: 'Crosswind',
    goal: [
      'Пересеките Z = −5 м при ветре 16 м/с. Держитесь в полосе X = ±1,5 м.',
      'Cross Z = −5 m in a 16 m/s crosswind. Stay inside X = ±1.5 m.',
    ],
    hint: [
      'Сила сопротивления зависит от площади проекции и квадрата скорости воздуха относительно машины.',
      'Drag depends on projected area and relative airspeed squared.',
    ],
  },
  {
    id: 12,
    preset: 8,
    ru: 'Прочность и связность',
    en: 'Redundancy',
    goal: [
      'Ударьте манекен с импульсом от 60 Н·с. Сохраните привод и два независимых пути к ядру от батареи.',
      'Hit the dummy with at least 60 N·s. Retain drive and two independent paths from battery to core.',
    ],
    hint: [
      'После удаления любого одного шва батарея должна остаться связана с ядром. Добавьте вторую опору.',
      'Removing any one weld must leave a path to the core. Add a second brace.',
    ],
  },
  {
    id: 13,
    preset: 0,
    ru: 'Gravity Heist',
    en: 'Gravity Heist',
    goal: [
      'Переключите гравитацию и доставьте груз за Z = −8 м в полосе X = ±6 м.',
      'Switch gravity and deliver the payload beyond Z = −8 m within X = ±6 m.',
    ],
    hint: [
      'Клавиша гравитации наклоняет вектор ускорения к дальней стене. Масса груза постоянна.',
      'Gravity switch tilts acceleration toward the far wall. Payload mass stays constant.',
    ],
  },
  {
    id: 14,
    preset: 1,
    ru: 'Breakpoint',
    en: 'Breakpoint',
    goal: [
      'Сорвите верхнюю секцию с опоры до расхода 55 кДж.',
      'Break the upper section off its base before expending 55 kJ.',
    ],
    hint: [
      'Срабатывает измеренный импульс в слабом соединении. Сначала разгонитесь, затем ударьте.',
      'A measured impulse breaks the weak connection. Accelerate before impact.',
    ],
  },
  {
    id: 15,
    preset: 10,
    ru: 'Orbital Rescue',
    en: 'Orbital Rescue',
    goal: [
      'Сблизьтесь до 3 м медленнее 1,65 м/с. Удерживайте вторую группу, буксируйте груз за Z = −8 м.',
      'Close within 3 m below 1.65 m/s. Hold secondary and tow the payload beyond Z = −8 m.',
    ],
    hint: [
      'Здесь g = 0,35 м/с². При расстоянии более 4,2 м трос отпускает груз. Это локальная модель слабой тяжести.',
      'Local low gravity is 0.35 m/s². The tether releases beyond 4.2 m. This models a local field, not an orbit.',
    ],
  },
  {
    id: 16,
    preset: 0,
    ru: 'Chain Reaction',
    en: 'Chain Reaction',
    goal: [
      'Запустите цепь из пяти падающих секций. Не заезжайте за вторую секцию.',
      'Start a five-section domino chain. Keep your chassis behind the second section.',
    ],
    hint: [
      'Толкните первую секцию и затормозите. Дальше импульс передаётся при контактах.',
      'Push the first section and brake. Subsequent contacts carry the impulse.',
    ],
  },
  {
    id: 17,
    preset: 0,
    ru: 'Scrap Engineers',
    en: 'Scrap Engineers',
    goal: [
      'Проедьте змейку за Z = −8 м. Не более 16 деталей, без полётных модулей и тяжёлой брони.',
      'Slalom beyond Z = −8 m using at most 16 parts, no lift units or heavy plates.',
    ],
    hint: [
      'Держитесь справа, затем слева, затем справа. Сбавляйте скорость перед поворотом.',
      'Go right, left, then right. Slow down before each turn.',
    ],
  },
  {
    id: 18,
    preset: 1,
    ru: 'Physics Detective',
    en: 'Physics Detective',
    goal: [
      'Изучите последний отрыв в повторе. Измените сборку и выдержите удар от 80 Н·с без потери деталей.',
      'Review the last detachment, change build and survive 80 N·s without losing a part.',
    ],
    hint: [
      'Сравните место отрыва и ближайший предшествующий удар. Если данных нет, сначала проведите бой.',
      'Compare the break with the preceding impact. If no trace is available, fight first.',
    ],
  },
]
export function setup(id: number) {
  const mission = challenges[id - 1]
  const bp = structuredClone(presets[mission.preset])
  const ballast = (x: number, i: number) =>
    bp.parts.push({ id: 'W' + i, type: 'weight', p: [x, 0.75, 0.125], rot: [0, 0, 0] })
  if (id === 4) ballast(0.5, 0)
  if (id === 6) {
    ballast(-0.25, 0)
    ballast(0.25, 1)
  }
  if (id === 10) bp.parts = bp.parts.filter((p) => p.type !== 'vector' || p.p[0] < 0)
  if ([4, 6, 10].includes(id)) {
    bp.id = 'LAB' + id
    bp.name += ' / ' + id
    bp.connections = connections(bp.parts)
  }
  return bp
}

function paths(bp: RobotBlueprint, frame: ReplayFrame) {
  const core = bp.parts.find((p) => parts[p.type].cat === 'core')!.id
  const links = frame.robots[0].connections.filter((c) => c.health > 0)
  return bp.parts.some(
    (p) =>
      parts[p.type].cat === 'battery' &&
      links.every((skip) => {
        const reachable = new Set([core])
        for (let i = 0; i < bp.parts.length; i++) {
          const count = reachable.size
          for (const c of links) {
            if (c === skip) continue
            if (reachable.has(c.a)) reachable.add(c.b)
            if (reachable.has(c.b)) reachable.add(c.a)
          }
          if (count === reachable.size) break
        }
        return reachable.has(p.id)
      }),
  )
}
const deg = (q: number[]) =>
  (Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q[0] * q[0] + q[2] * q[2])))) * 180) / Math.PI
const len = (a: V) => Math.hypot(...a)
const fmt = (a: number, d = 1) => a.toFixed(d)
type Reading = { x: number; y: number; mass: number }
export class Experiment {
  passed = false
  progress = ''
  get referenceReady() {
    return !!this.record && [1, 5, 6].includes(this.id)
  }
  get id() {
    return this.config.challenge ?? 0
  }
  get reference() {
    return this.record ?? this.baseline
  }
  private baseline?: Reading
  private record?: Reading
  private ticks = 0
  private metric = 0
  private peak = 0
  private last = 0
  private before = 0
  private distance = 0
  private active = false
  private failed = false
  private elapsed = 0
  private impulse = 0
  private readonly bp: RobotBlueprint
  private readonly stats
  private readonly incident?: string
  private readonly originalMass?: number
  constructor(
    private config: MatchConfig,
    previous?: Experiment,
    replay?: ReplayFrame[],
    pilot = 0,
  ) {
    this.bp = config.robots[0]
    this.stats = analyze(this.bp)
    if (previous?.config.challenge === config.challenge)
      this.baseline = previous?.record ?? previous?.baseline
    if (config.challenge === 18 && replay?.length) {
      this.originalMass = replay[0].robots[pilot].mass
      const incident = replay
        .flatMap((f) => f.events)
        .reverse()
        .find((e) => e.robot === pilot && e.kind === 'detach')
      if (incident) this.incident = incident.part
    }
  }
  update(frame: ReplayFrame, input: Input) {
    if (this.passed || this.failed || frame.tick <= this.elapsed) return
    const dt = (frame.tick - this.elapsed) / 60
    this.elapsed = frame.tick
    const r = frame.robots[0],
      mass = r.mass,
      speed = len(r.v),
      spent = (this.stats.capacity - r.energy) / 1000
    const energy = (mass * speed ** 2) / 2,
      moving = Math.abs(input.drive) > 0.8
    const get = (kind: string) => frame.hazards.find((h) => h.kind === kind)
    const wheel = r.parts.filter((p) => p.load > 0 && p.load < 10000)
    const cargo = get('cargo'),
      dummy = get('dummy'),
      base = this.baseline
    const first = frame.events.filter((e) => e.robot === 0).reduce((m, e) => Math.max(m, e.impulse), 0)
    this.distance += dt * speed
    this.impulse = Math.max(this.impulse, first)
    const record = (x: number, y: number) => {
      this.record ??= { x, y, mass }
    }
    switch (this.config.challenge) {
      case 1: {
        if (moving && !input.turn && !input.boost && speed > 0.24) {
          if (!this.ticks) this.before = speed
          this.ticks += dt
          if (this.ticks > 0.48) {
            const a = (speed - this.before) / this.ticks
            if (Math.abs(a * mass - 240) < 43.2) record(mass, a)
          }
        } else this.ticks = 0
        const a = this.record?.y ?? 0
        this.progress = (base ? fmt(base.y, 2) + ' → ' : '') + fmt(a, 2) + ' m/s² · ' + mass + ' kg'
        this.passed =
          !!base &&
          !!this.record &&
          Math.abs(base.mass - mass) >= 10 &&
          (base.y - a) * (mass - base.mass) > 0
        break
      }
      case 2:
        if (first >= 80) {
          this.metric = Math.max(this.metric, this.last - speed)
          this.before = this.last * mass
        }
        this.passed = this.metric >= 1 && !!dummy && Math.abs(dummy.p[2]) > 0.015 && this.impulse >= 80
        this.progress =
          fmt(this.impulse, 0) + ' N·s · ' + fmt(this.before, 0) + ' → ' + fmt(speed * mass, 0) + ' kg·m/s'
        break
      case 3:
        if (speed >= 3 && !this.record) record(mass, energy)
        this.progress = fmt(this.record?.y ?? 0, 0) + ' → ' + fmt(energy, 0) + ' J'
        this.passed =
          !!this.record &&
          this.record.mass === mass &&
          speed >= 7 &&
          energy > this.record.y * 4 &&
          !this.impulse
        break
      case 4:
        this.peak = Math.max(this.peak, r.p[1])
        this.progress = 'X ' + fmt(this.stats.com[0] * 100) + ' cm · Y ' + fmt(this.peak) + ' m'
        this.passed =
          Math.abs(this.stats.com[0]) <= 0.06 &&
          r.p[2] < -4 &&
          this.peak > 1 &&
          r.p[1] < 0.61 &&
          deg(r.q) < 25
        break
      case 5: {
        const lever = this.bp.parts.find((p) => ['flipper', 'lifter'].includes(p.type))
        if (cargo && lever) {
          const arm = parts[lever.type].size[2] * 0.95
          if (input.primary && Math.hypot(cargo.p[0] - r.p[0], cargo.p[2] - r.p[2]) < 2.8)
            this.active = true
          if (this.active) this.peak = Math.max(this.peak, cargo.p[1] - 0.35)
          if (this.peak >= 0.08) record(arm, this.peak)
          this.progress =
            (base ? fmt(base.x, 2) + ' → ' : '') + fmt(arm, 2) + ' m · ΔY ' + fmt(this.peak, 2) + ' m'
          this.passed = !!base && !!this.record && Math.abs(arm - base.x) > 0.1
        } else this.progress = 'JACK / VAULT'
        break
      }
      case 6: {
        if (Math.abs(input.turn) > 0.8 && !moving) {
          this.ticks += dt
          if (this.ticks >= 0.3) record(this.stats.inertia[1], Math.abs(r.w[1]))
        }
        const I = this.stats.inertia[1]
        this.progress =
          (base ? fmt(base.x, 1) + ' → ' : '') +
          fmt(I, 1) +
          ' kg·m² · ' +
          fmt(this.record?.y ?? 0, 2) +
          ' rad/s'
        this.passed =
          !!base &&
          !!this.record &&
          base.mass === mass &&
          Math.abs(base.x - I) > 1 &&
          Math.abs(base.y - this.record.y) > 0.01
        break
      }
      case 7: {
        if (
          wheel.some((p) => {
            const type = this.bp.parts.find((q) => q.id === p.id)!.type
            return (((Math.abs(p.rpm) * Math.PI) / 30) * parts[type].size[1]) / 2 - speed > 3
          })
        )
          this.ticks += dt
        this.progress = 'Z ' + fmt(r.p[2]) + ' m · ' + fmt(this.ticks) + ' / 3 s'
        this.passed = this.ticks < 3 && r.p[2] < -6 && speed < 0.55
        break
      }
      case 8:
        this.active ||= input.primary && this.bp.parts.some((p) => p.type === 'flipper')
        this.peak = Math.max(this.peak, dummy ? deg(dummy.q) : 0)
        this.progress = fmt(this.peak, 0) + '° · ' + fmt(spent, 0) + ' kJ'
        this.passed = this.active && this.peak >= 80 && spent < 90
        break
      case 9: {
        const rpm = r.parts.reduce(
          (max, p, i) =>
            parts[this.bp.parts[i].type].cat === 'rotor' && !p.detached
              ? Math.max(max, Math.abs(p.rpm))
              : max,
          0,
        )
        this.ticks = rpm >= 180 && r.temp < 70 ? this.ticks + dt : 0
        this.progress =
          fmt(this.ticks) + ' / 6 s · ' + fmt(this.distance) + ' m · ' + fmt(r.temp, 0) + ' °C'
        this.passed = this.ticks >= 6 && this.distance > 4
        break
      }
      case 10:
        this.ticks = r.p[1] >= 1 && r.p[1] <= 5 && speed < 0.48 && deg(r.q) < 10 ? this.ticks + dt : 0
        this.progress = fmt(r.p[1]) + ' m · ' + fmt(speed, 2) + ' m/s · ' + fmt(this.ticks) + ' / 2 s'
        this.passed = this.ticks >= 2
        break
      case 11:
        this.peak = Math.max(this.peak, Math.abs(r.p[0]))
        this.progress = 'X ±' + fmt(this.peak) + ' m · Z ' + fmt(r.p[2]) + ' m'
        this.passed = r.p[2] < -5 && this.peak <= 1.5
        break
      case 12:
        this.progress = fmt(this.impulse, 0) + ' N·s · ' + wheel.length + ' / 2'
        this.passed =
          this.impulse >= 60 &&
          wheel.length >= 2 &&
          !!dummy &&
          Math.abs(dummy.p[2]) > 0.1 &&
          paths(this.bp, frame)
        break
      case 13:
      case 15:
        this.active ||= this.config.challenge === 13 ? !!input.gravitySwitch : !!cargo?.active
        this.progress = (this.active ? '✓ ' : '') + 'Z ' + fmt(cargo?.p[2] ?? 0) + ' / −8 m'
        this.passed = this.active && !!cargo && cargo.p[2] < -8 && Math.abs(cargo.p[0]) < 6
        break
      case 14:
        this.progress = fmt(this.impulse, 0) + ' N·s · ' + fmt(spent, 0) + ' / 55 kJ'
        this.passed = get('target')?.active === false && spent < 55
        break
      case 16: {
        const fallen = frame.hazards.filter((h) => h.kind === 'target' && deg(h.q) > 45).length
        this.progress = fallen + ' / 5'
        this.failed = r.p[2] < 1.15
        this.passed = !this.failed && fallen === 5
        break
      }
      case 17:
        this.failed =
          this.bp.parts.length > 16 ||
          this.bp.parts.some((p) => ['armor', 'vector', 'fan', 'thruster'].includes(p.type))
        this.progress = this.failed ? '× 16' : 'Z ' + fmt(r.p[2]) + ' / −8 m'
        this.passed = !this.failed && r.p[2] < -8 && Math.abs(r.p[0]) < 6
        break
      case 18:
        this.peak = Math.max(this.peak, ...r.parts.map((p) => +p.detached))
        this.progress = (this.incident ?? '⏮') + ' · ' + fmt(this.impulse, 0) + ' N·s'
        this.passed =
          !!this.incident &&
          this.originalMass !== this.stats.mass &&
          this.impulse >= 80 &&
          !this.peak &&
          !!dummy &&
          Math.abs(dummy.p[2]) > 0.3
        break
    }
    this.last = speed
  }
}
