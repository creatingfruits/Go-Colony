import { OUT, dot, ell, gloss, lgrad, lin, limb, poly, rbox, shade, blit, type Ctx } from './kit';
import { heldSprite, hasHeld } from './icons';
import type { Role } from '../data/defs';

export type HatKind =
  | 'straw'
  | 'beanie'
  | 'hardhat'
  | 'cap'
  | 'bandana'
  | 'headband'
  | 'chef'
  | 'leathercap'
  | 'bucket'
  | 'hood'
  | 'horns'
  | 'wool'
  | 'wizard';

export interface PersonLook {
  skin: string;
  hair: string;
  hairStyle: number;
  shirt: string;
  pants: string;
  hat?: { kind: HatKind; color: string } | null;
  apron?: string | null;
  /** Cores de equipamento (metal/couro). */
  armor?: string | null;
  helmet?: string | null;
  shield?: string | null;
  /** Cor da bolsa/mochila nas costas. */
  bag?: string | null;
  /** Torso nu (sem camisa). */
  bare?: boolean;
  pointedEars?: boolean;
  scale?: number;
}

export interface PersonPose {
  facing: 1 | -1;
  /** Fase da caminhada (radianos). */
  walk: number;
  moving: boolean;
  /** Ângulo do braço que trabalha (radianos) quando `working`. */
  swing: number;
  working: boolean;
  fighting: boolean;
  lying: boolean;
  /** Tempo em segundos (respiração, piscar). */
  t: number;
  held: { icon: string; color: string } | null;
  flash: boolean;
  /** Animação específica da atividade (mexer panela, serrar, carregar...). */
  act?: PersonAct | null;
  /** Item levado nos braços (sprite 16x16) e se a pilha é grande. */
  carry?: HTMLCanvasElement | null;
  carryBig?: boolean;
}

export type PersonAct = 'cast' | 'meditate' | 'carry' | 'stir' | 'saw' | 'stoke' | 'crank' | 'weave' | 'bend' | 'scrape' | 'eat' | 'talk';

export const SKINS = ['#f2c9a0', '#e8b890', '#d9a273', '#c68b5c', '#a8714a', '#f5d2b0'];
export const HAIRS = ['#3b2a20', '#7a4a22', '#d8b04a', '#1d1d24', '#a33a2a', '#c8c8c8'];
export const SHIRTS = ['#b0413e', '#3e6bb0', '#d6a43a', '#4a8f5a', '#8a4fa8', '#3e9aa0', '#c06a3a'];
const PANTS = ['#4a4e69', '#5a4a3a', '#3a4a3a', '#4a3a4a'];

const ROLE_HAT: Record<Role, { kind: HatKind; color: string } | null> = {
  farmer: { kind: 'straw', color: '#e0c060' },
  woodcutter: { kind: 'beanie', color: '#c04a3a' },
  miner: { kind: 'hardhat', color: '#f0c020' },
  builder: { kind: 'cap', color: '#e8803a' },
  hauler: { kind: 'bandana', color: '#5a8ad0' },
  crafter: { kind: 'headband', color: '#8a4fa8' },
  cook: { kind: 'chef', color: '#fafafa' },
  smith: { kind: 'leathercap', color: '#7a5128' },
  fisher: { kind: 'bucket', color: '#4a9a6a' },
  soldier: null,
  mage: { kind: 'wizard', color: '#6a4fc8' },
};
const ROLE_APRON: Partial<Record<Role, string>> = { cook: '#f4f4f0', smith: '#6a4a2a', crafter: '#c8a878' };

/** Aparência de um colono: cor da pele/cabelo/camisa por identidade; chapéu e avental pela função. */
export function colonistLook(
  id: number,
  role: Role,
  gear: { armor?: string; helmet?: string; shield?: string; bag?: string; clothes?: string | null; clothesBare: boolean },
): PersonLook {
  return {
    skin: SKINS[id % SKINS.length],
    hair: HAIRS[(id * 3 + 1) % HAIRS.length],
    hairStyle: (id * 7) % 5,
    shirt: gear.clothes ?? SHIRTS[(id * 2) % SHIRTS.length],
    pants: PANTS[id % PANTS.length],
    hat: gear.helmet ? null : ROLE_HAT[role],
    apron: ROLE_APRON[role] ?? null,
    armor: gear.armor ?? null,
    helmet: gear.helmet ?? null,
    shield: gear.shield ?? null,
    bag: gear.bag ?? null,
    bare: gear.clothesBare && !gear.armor,
  };
}

function hair(ctx: Ctx, style: number, c: string): void {
  const cap = (r = 3.7) => {
    ctx.beginPath();
    ctx.ellipse(0, -14.6, r, 3.5, 0, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(r - 0.2, -14.6, r - 0.4, -14);
    ctx.lineTo(-r + 0.4, -14);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, -18, 0, -13, shade(c, 1.3), shade(c, 0.8));
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = OUT;
    ctx.stroke();
  };
  if (style === 3) {
    for (const [x, y, r] of [[-2.4, -16.6, 1.8], [0, -17.6, 2], [2.4, -16.6, 1.8], [-3.3, -14.8, 1.4], [3.3, -14.8, 1.4]]) ell(ctx, x, y, r, r, c, 0.55);
    return;
  }
  if (style === 1) {
    limb(ctx, -3.5, -14, -3.7, -9.4, c, 1.8, 0.5);
    limb(ctx, 3.5, -14, 3.7, -9.4, c, 1.8, 0.5);
  }
  if (style === 2) limb(ctx, -3.4, -15, -5.2, -10.4, c, 1.9, 0.5);
  cap(style === 4 ? 3.5 : 3.8);
  if (style === 4) lin(ctx, -3, -14.4, 3, -14.4, 'rgba(0,0,0,0.2)', 0.4);
}

function hat(ctx: Ctx, kind: HatKind, c: string): void {
  switch (kind) {
    case 'straw':
      ell(ctx, 0, -16.5, 6.4, 1.5, c, 0.7);
      ctx.beginPath();
      ctx.ellipse(0, -17.4, 3.5, 2.6, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = lgrad(ctx, 0, -20, 0, -16.5, shade(c, 1.2), shade(c, 0.85));
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      rbox(ctx, -3.4, -17.6, 6.8, 1, 0.3, '#c0402a', 0.3, false);
      break;
    case 'beanie':
      ctx.beginPath();
      ctx.ellipse(0, -15.2, 3.9, 3.7, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = lgrad(ctx, 0, -19, 0, -15, shade(c, 1.25), shade(c, 0.8));
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      rbox(ctx, -4, -15.9, 8, 1.7, 0.7, shade(c, 0.78), 0.55);
      dot(ctx, 0, -19.2, 1.1, '#f4f1e6');
      break;
    case 'hardhat':
      ctx.beginPath();
      ctx.ellipse(0, -15.4, 4.1, 3.8, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = lgrad(ctx, 0, -19, 0, -15, shade(c, 1.25), shade(c, 0.85));
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      rbox(ctx, -4.8, -16.1, 9.6, 1.5, 0.6, shade(c, 0.8), 0.6);
      dot(ctx, 1.6, -17.4, 1.2, '#fff6c0');
      lin(ctx, 0, -19, 0, -16.2, shade(c, 0.7), 0.4);
      break;
    case 'cap':
      ctx.beginPath();
      ctx.ellipse(0, -15.4, 3.9, 3.5, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = lgrad(ctx, 0, -19, 0, -15, shade(c, 1.25), shade(c, 0.8));
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      rbox(ctx, 0.4, -15.9, 5.2, 1.3, 0.6, shade(c, 0.75), 0.55);
      break;
    case 'bandana':
      rbox(ctx, -3.9, -16.6, 7.8, 1.9, 0.8, c, 0.6);
      poly(ctx, [-3.6, -15.6, -6, -14.6, -5.2, -16.8], c, 0.45);
      break;
    case 'headband':
      rbox(ctx, -3.8, -16.3, 7.6, 1.2, 0.5, c, 0.55);
      dot(ctx, 3.2, -15.7, 0.5, '#fff2b0');
      break;
    case 'chef':
      rbox(ctx, -2.8, -19, 5.6, 3.4, 0.6, c, 0.6);
      for (const [x, y] of [[-2, -21.2], [0, -22], [2, -21.2]]) ell(ctx, x, y, 2, 1.8, c, 0.55);
      rbox(ctx, -3.5, -16.5, 7, 1.1, 0.4, shade(c, 0.9), 0.5);
      break;
    case 'leathercap':
      ctx.beginPath();
      ctx.ellipse(0, -15.2, 3.9, 3.3, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = lgrad(ctx, 0, -18.6, 0, -15, shade(c, 1.4), shade(c, 0.85));
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      rbox(ctx, -4, -15.9, 8, 1.2, 0.5, shade(c, 0.7), 0.5);
      break;
    case 'bucket':
      ell(ctx, 0, -16.1, 5.6, 1.3, c, 0.65);
      rbox(ctx, -3.3, -19, 6.6, 3.4, 1.2, c, 0.65);
      lin(ctx, -3.2, -17.6, 3.2, -17.6, shade(c, 0.7), 0.4);
      break;
    case 'wizard': {
      // Chapéu pontudo de mago, com aba larga, faixa e estrela.
      ell(ctx, 0, -15.6, 6.4, 1.6, shade(c, 0.85), 0.7);
      poly(ctx, [-3.8, -15.8, 3.8, -15.8, 1.4, -22, -2.4, -23.4], c, 0.8, true);
      poly(ctx, [-3.8, -15.8, 3.8, -15.8, 3.5, -17, -3.5, -17], shade(c, 0.7), 0.4);
      dot(ctx, 0.4, -19.4, 0.8, '#ffe27a');
      lin(ctx, -2.4, -23.4, -3.6, -22.4, shade(c, 1.2), 0.5);
      break;
    }
    case 'hood':
      ctx.beginPath();
      ctx.moveTo(-4.6, -9.6);
      ctx.quadraticCurveTo(-5.6, -20, 0, -20.4);
      ctx.quadraticCurveTo(5.6, -20, 4.6, -9.6);
      ctx.lineTo(3.3, -12.4);
      ctx.quadraticCurveTo(0, -11.6, -3.3, -12.4);
      ctx.closePath();
      ctx.fillStyle = lgrad(ctx, 0, -20, 0, -10, shade(c, 1.2), shade(c, 0.7));
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      break;
    case 'horns':
      ctx.beginPath();
      ctx.ellipse(0, -15.2, 4.2, 3.8, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = lgrad(ctx, 0, -19, 0, -15, '#9aa0aa', '#5a606a');
      ctx.fill();
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      for (const s of [-1, 1]) poly(ctx, [s * 3.8, -16, s * 6.8, -19.4, s * 5.6, -15], '#e8e0c8', 0.55);
      break;
    case 'wool':
      poly(ctx, [0, -22, 4.2, -15.4, -4.2, -15.4], c, 0.7, true);
      rbox(ctx, -4.4, -16.4, 8.8, 1.6, 0.7, shade(c, 0.75), 0.55);
      dot(ctx, 0, -22, 1, '#f4f1e6');
      break;
  }
}

function helmetGear(ctx: Ctx, c: string): void {
  ctx.beginPath();
  ctx.ellipse(0, -15.2, 4.3, 4.1, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(4.3, -13.4);
  ctx.lineTo(-4.3, -13.4);
  ctx.closePath();
  ctx.fillStyle = lgrad(ctx, -4, -19, 4, -13, shade(c, 1.4), shade(c, 0.7));
  ctx.fill();
  ctx.lineWidth = 0.75;
  ctx.strokeStyle = OUT;
  ctx.stroke();
  rbox(ctx, -0.8, -15.4, 1.6, 3.6, 0.4, shade(c, 0.85), 0.5);
  rbox(ctx, -4.5, -15, 9, 1.1, 0.4, shade(c, 0.8), 0.55);
  poly(ctx, [0, -20.8, 1.1, -18.6, -1.1, -18.6], '#d84040', 0.4);
  gloss(ctx, -3, -18, 2.4, 1, 0.45);
}

/**
 * Desenha uma pessoa com os pés na origem, olhando para a direita (o chamador pode espelhar).
 * Pernas, braços, ferramenta, armadura e chapéu são desenhados a cada frame: a animação é fluida.
 */
export function drawPerson(ctx: Ctx, look: PersonLook, pose: PersonPose): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const sc = look.scale ?? 1;
  ctx.scale(pose.facing * sc, sc);
  if (pose.lying) {
    ctx.translate(-1, -3.4);
    ctx.rotate(-Math.PI / 2);
    ctx.translate(0, 3.4);
  }
  const act = pose.lying ? null : (pose.act ?? null);
  // Inclinação do corpo conforme a atividade (para frente ao plantar/raspar, para trás ao carregar).
  const lean =
    act === 'bend' ? 0.4 + Math.sin(pose.t * 3.2) * 0.1 : act === 'scrape' ? 0.28 : act === 'carry' ? -0.07 : act === 'stoke' ? 0.14 : act === 'saw' ? 0.12 : 0;
  if (lean) ctx.rotate(lean);
  if (act === 'meditate') ctx.translate(0, 2.2);
  const T = pose.t;
  const breathe = pose.moving ? 0 : Math.sin(pose.t * 2.2) * 0.12;
  const s = Math.sin(pose.walk);
  const shirt = look.bare ? look.skin : look.shirt;
  const pants = look.pants;

  // mochila nas costas (atrás do corpo)
  if (look.bag) {
    rbox(ctx, -7, -11.2 + breathe, 4.6, 7, 1.8, look.bag, 0.75);
    rbox(ctx, -7, -11.2 + breathe, 4.6, 2.6, 1.4, shade(look.bag, 0.78), 0.55);
    rbox(ctx, -6.4, -7.4 + breathe, 3.4, 2.4, 0.8, shade(look.bag, 1.15), 0.5);
    lin(ctx, -3.4, -10.6, -3.2, -6, shade(look.bag, 0.65), 0.7);
  }
  // braço de trás
  const farA = pose.moving ? 0.5 * s : 0.12;
  const arm = (shoulderX: number, a: number, color: string): [number, number] => {
    const hx = shoulderX + Math.sin(a) * 4.5;
    const hy = -10.6 + breathe + Math.cos(a) * 4.5;
    limb(ctx, shoulderX, -10.6 + breathe, hx, hy, color, 1.9, 0.55);
    dot(ctx, hx, hy, 1.15, look.skin);
    return [hx, hy];
  };
  const farColor = look.bare ? look.skin : shade(shirt, 0.85);
  const armTo = (sx: number, hx: number, hy: number, color: string): void => {
    limb(ctx, sx, -10.6 + breathe, hx, hy, color, 1.9, 0.55);
    dot(ctx, hx, hy, 1.15, look.skin);
  };
  const sinT = Math.sin(T * 9);
  if (act === 'carry') armTo(-3, 2.4, -8.7 + (pose.moving ? Math.sin(pose.walk * 2) * 0.35 : 0), farColor);
  else if (act === 'saw') armTo(-3, 3.2 + Math.sin(T * 9) * 1.5, -8.4, farColor);
  else if (act === 'weave') armTo(-3, 2.8 + sinT * 1.3, -8.6, farColor);
  else if (act === 'bend') armTo(-3, 5.4 + Math.sin(T * 4 + 1) * 0.8, -4.2 + Math.cos(T * 4) * 0.8, farColor);
  else if (act === 'cast') armTo(-3, -2.4, -15.4 + Math.sin(T * 14) * 0.6, farColor);
  else if (act === 'meditate') armTo(-3, -1.6, -5.2, farColor);
  else if (act === 'eat' || act === 'stir' || act === 'stoke' || act === 'crank' || act === 'scrape') arm(-3, 0.14, farColor);
  else if (act === 'talk') arm(-3, 0.3 + Math.sin(T * 4) * 0.1, farColor);
  else arm(-3, -farA, farColor);

  // pernas
  const leg = (x: number, phase: number) => {
    const sw = pose.moving ? Math.sin(pose.walk + phase) : 0;
    const lift = pose.moving ? Math.max(0, -Math.cos(pose.walk + phase)) * 1.5 : 0;
    const fx = x + sw * 1.9;
    limb(ctx, x, -5.6, fx, -1.2 - lift, pants, 2.2, 0.55);
    ell(ctx, fx + 0.5, -0.7 - lift, 1.8, 1.1, '#4a3424', 0.5);
  };
  leg(-1.3, 0);
  leg(1.3, Math.PI);

  // torso
  rbox(ctx, -3.3, -11.4 + breathe, 6.6, 6.6, 1.8, shirt, 0.7);
  if (!look.bare) lin(ctx, -3, -6.4, 3, -6.4, shade(shirt, 0.65), 0.5);
  rbox(ctx, -3.3, -7.2, 6.6, 1, 0.4, '#5a3c20', 0.4, false);
  if (look.apron) {
    rbox(ctx, -2.6, -10.2, 5.2, 5.6, 1, look.apron, 0.55);
    lin(ctx, -2.6, -9.6, 2.6, -9.6, shade(look.apron, 0.75), 0.4);
  }
  if (look.armor) {
    ctx.beginPath();
    ctx.moveTo(-3.8, -11.4 + breathe);
    ctx.lineTo(3.8, -11.4 + breathe);
    ctx.lineTo(3.2, -5.2);
    ctx.lineTo(-3.2, -5.2);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, -3.8, -11, 3.8, -5, shade(look.armor, 1.4), shade(look.armor, 0.7));
    ctx.fill();
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    lin(ctx, 0, -10.6, 0, -5.6, shade(look.armor, 0.6), 0.4);
    ell(ctx, -3.7, -11, 1.5, 1.2, shade(look.armor, 1.1), 0.5);
    ell(ctx, 3.7, -11, 1.5, 1.2, shade(look.armor, 1.1), 0.5);
    gloss(ctx, -2.9, -10.4, 1.4, 3.2, 0.4);
  }

  // escudo (braço de trás)
  if (look.shield) {
    ctx.beginPath();
    ctx.moveTo(-4.2, -11.4);
    ctx.quadraticCurveTo(-8.6, -11.4, -8.4, -8);
    ctx.quadraticCurveTo(-8.2, -4.6, -4.2, -3.4);
    ctx.quadraticCurveTo(-0.6, -4.6, -0.2, -8);
    ctx.quadraticCurveTo(-0.2, -11.4, -4.2, -11.4);
    ctx.fillStyle = lgrad(ctx, -8, -11, -1, -4, shade(look.shield, 1.4), shade(look.shield, 0.7));
    ctx.fill();
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    dot(ctx, -4.4, -7.8, 1.2, '#d8b050');
    lin(ctx, -4.4, -11, -4.4, -4, shade(look.shield, 0.6), 0.4);
  }

  // braço da frente + ferramenta
  const held = pose.held && hasHeld(pose.held.icon) ? pose.held : null;
  let a: number;
  if (pose.working || pose.fighting) a = pose.swing;
  else if (held) a = 0.55;
  else a = pose.moving ? -0.5 * s : -0.12;
  const frontColor = look.bare ? look.skin : shirt;
  let hand: [number, number];
  const bob = pose.moving ? Math.sin(pose.walk * 2) * 0.35 : 0;
  if (act === 'carry') {
    // Os dois braços seguram o item na frente do peito.
    if (pose.carry) {
      const big = pose.carryBig ? 10.5 : 8;
      ctx.drawImage(pose.carry, 4.6 - big / 2 + 0.6, -9.4 + bob - big / 2, big, big);
    }
    hand = [4.2, -8.2 + bob];
    armTo(3.1, hand[0], hand[1], frontColor);
  } else if (act === 'cast') {
    // Braço erguido com o cajado: orbe brilha enquanto lança.
    hand = [3.4, -15.6 + Math.sin(T * 14) * 0.6];
    armTo(3.1, hand[0], hand[1], frontColor);
    if (held) {
      ctx.save();
      ctx.translate(hand[0], hand[1]);
      ctx.scale(0.78, 0.78);
      blit(ctx, heldSprite(held.icon, held.color), -8, -14.6);
      ctx.restore();
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(T * 24);
      dot(ctx, hand[0] + 0.4, hand[1] - 8.6, 2.6, held.color);
      ctx.globalAlpha = 1;
    }
  } else if (act === 'meditate') {
    hand = [1.6, -5.2];
    armTo(3.1, hand[0], hand[1], frontColor);
  } else if (act === 'stir') {
    hand = [4.8 + Math.cos(T * 7) * 1.2, -8.4 + Math.sin(T * 7) * 0.9];
    armTo(3.1, hand[0], hand[1], frontColor);
    lin(ctx, hand[0], hand[1], hand[0] + 1.8, hand[1] + 2.4, '#8a5a2c', 0.8);
    ell(ctx, hand[0] + 2, hand[1] + 2.7, 0.9, 0.7, '#b07a40', 0.4, false);
  } else if (act === 'stoke') {
    hand = [5 + Math.sin(T * 3) * 1.5, -9.2];
    armTo(3.1, hand[0], hand[1], frontColor);
    lin(ctx, hand[0], hand[1], hand[0] + 3.4, hand[1] - 0.4, '#6b7480', 0.8);
  } else if (act === 'crank') {
    hand = [4.4 + Math.cos(T * 4) * 1.8, -9.4 + Math.sin(T * 4) * 1.8];
    armTo(3.1, hand[0], hand[1], frontColor);
    lin(ctx, 4.4, -9.4, hand[0], hand[1], '#8a5a2c', 0.7);
  } else if (act === 'saw') {
    hand = [3.6 + Math.sin(T * 9) * 1.5, -8.8];
    armTo(3.1, hand[0], hand[1], frontColor);
    // serra e tábua
    poly(ctx, [hand[0], hand[1] - 0.6, hand[0] + 7, hand[1] - 0.2, hand[0] + 7, hand[1] + 0.9, hand[0], hand[1] + 0.5], '#c8ccd2', 0.45);
    for (let k = 0; k < 6; k++) lin(ctx, hand[0] + 0.8 + k, hand[1] + 0.9, hand[0] + 1.1 + k, hand[1] + 1.6, '#8e939c', 0.3);
    rbox(ctx, 6.6, -7.4, 6, 1.7, 0.4, '#b88a4c', 0.5);
  } else if (act === 'weave') {
    hand = [4.4 - sinT * 1.3, -8.6];
    armTo(3.1, hand[0], hand[1], frontColor);
    lin(ctx, 2.8 + sinT * 1.3, -8.6, hand[0], hand[1], '#e8e0c0', 0.35);
  } else if (act === 'bend') {
    hand = [6.2 + Math.sin(T * 4) * 0.8, -3.6 + Math.sin(T * 4 + 1.6) * 1.2];
    armTo(3.1, hand[0], hand[1], frontColor);
  } else if (act === 'scrape') {
    hand = [5.4 + Math.sin(T * 10) * 1.6, -5.4];
    armTo(3.1, hand[0], hand[1], frontColor);
    lin(ctx, hand[0], hand[1], hand[0] + 2.2, hand[1] + 0.4, '#c8ccd2', 0.7);
  } else if (act === 'eat') {
    hand = [2.7, -12.6 + Math.sin(T * 8) * 0.5];
    armTo(3.1, hand[0], hand[1], frontColor);
    if (pose.carry) ctx.drawImage(pose.carry, hand[0] - 1.6, hand[1] - 3.4, 5, 5);
  } else if (act === 'talk') {
    hand = [3.1 + Math.sin(1.2 + Math.sin(T * 6) * 0.4) * 4.5, -10.6 + Math.cos(1.2 + Math.sin(T * 6) * 0.4) * 4.5];
    armTo(3.1, hand[0], hand[1], frontColor);
  } else {
    hand = arm(3.1, a, frontColor);
  }
  if (held && !act) {
    ctx.save();
    ctx.translate(hand[0], hand[1]);
    ctx.rotate(pose.working || pose.fighting ? Math.PI - a : 0.35);
    ctx.scale(0.78, 0.78);
    blit(ctx, heldSprite(held.icon, held.color), -8, -14.6);
    ctx.restore();
  }

  // cabeça
  const headY = -14.2 + breathe;
  ctx.save();
  ctx.translate(0, headY + 14.2);
  ell(ctx, 0, -14.2, 3.5, 3.7, look.skin, 0.7);
  const ear = look.pointedEars ? 2.2 : 0.9;
  ell(ctx, -3.5, -14, 0.8, ear, look.skin, 0.5, false);
  ell(ctx, 3.5, -14, 0.8, ear, look.skin, 0.5, false);
  if (look.pointedEars) {
    poly(ctx, [-3.6, -15, -6, -16.4, -3.4, -13.2], look.skin, 0.5);
    poly(ctx, [3.6, -15, 6, -16.4, 3.4, -13.2], look.skin, 0.5);
  }
  hair(ctx, look.hairStyle, look.hair);
  const blink = Math.sin(pose.t * 1.3 + look.skin.length) > 0.985;
  if (pose.lying || blink) {
    lin(ctx, -2, -13.8, -0.6, -13.8, OUT, 0.55);
    lin(ctx, 0.8, -13.8, 2.2, -13.8, OUT, 0.55);
  } else {
    for (const x of [-1.3, 1.4]) {
      ell(ctx, x, -13.8, 0.75, 0.95, '#ffffff', 0, false);
      dot(ctx, x + 0.25, -13.7, 0.5, '#2a2030');
    }
  }
  ctx.beginPath();
  ctx.arc(0.1, -12.2, 1, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.lineWidth = 0.45;
  ctx.strokeStyle = '#7a3a2a';
  ctx.stroke();
  if (look.helmet) helmetGear(ctx, look.helmet);
  else if (look.hat) hat(ctx, look.hat.kind, look.hat.color);
  ctx.restore();

  if (pose.flash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.45)';
    ctx.fillRect(-12, -24, 24, 26);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ inimigos e monstros

export type EnemyArt = 'raider' | 'archer' | 'brute' | 'spider' | 'bat' | 'goblin' | 'golem' | 'skeleton' | 'wisp';

const ENEMY_LOOK: Record<'raider' | 'archer' | 'brute' | 'goblin', PersonLook> = {
  raider: { skin: '#c8956a', hair: '#2a1a14', hairStyle: 4, shirt: '#8a2a2a', pants: '#3a2a2a', hat: { kind: 'bandana', color: '#c03030' } },
  archer: { skin: '#d0a070', hair: '#3a2a1a', hairStyle: 0, shirt: '#4a6a2a', pants: '#3a3a2a', hat: { kind: 'hood', color: '#3f5f26' } },
  brute: { skin: '#b88a60', hair: '#222', hairStyle: 4, shirt: '#8a5a3a', pants: '#3a2a3a', bare: true, hat: { kind: 'horns', color: '#888' }, armor: null, scale: 1.3 },
  goblin: { skin: '#6aa84a', hair: '#2a3a1a', hairStyle: 4, shirt: '#6a4a2a', pants: '#3a3a2a', pointedEars: true, hat: { kind: 'leathercap', color: '#5a3a1a' }, scale: 0.85 },
};

export function drawEnemy(ctx: Ctx, kind: EnemyArt, pose: PersonPose): void {
  if (kind === 'spider') return drawSpider(ctx, pose);
  if (kind === 'bat') return drawBat(ctx, pose);
  if (kind === 'golem') return drawGolem(ctx, pose);
  if (kind === 'skeleton') return drawSkeleton(ctx, pose);
  if (kind === 'wisp') return drawWisp(ctx, pose);
  drawPerson(ctx, ENEMY_LOOK[kind], pose);
}

function drawSpider(ctx: Ctx, pose: PersonPose): void {
  ctx.save();
  ctx.scale(pose.facing, 1);
  const w = pose.moving ? pose.walk : pose.t * 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const base = -4.4 + i * 1.8;
      const sw = Math.sin(w * 1.6 + i * 1.3 + (side > 0 ? 0 : Math.PI)) * 1.2;
      const kx = side * 6.2 + sw;
      const ky = -4.8 - Math.abs(sw) * 0.4;
      ctx.beginPath();
      ctx.moveTo(base * 0.4, -4.2);
      ctx.quadraticCurveTo(kx, ky - 2.4, kx + side * 1.4, -0.6 + sw * 0.3);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = '#4a3a5a';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
  ell(ctx, -2.2, -5.2, 4.4, 3.6, '#3a2a4a', 0.8);
  ell(ctx, 3.2, -4.6, 2.6, 2.3, '#4a3a5a', 0.8);
  for (const [x, y] of [[-3.4, -6.6], [-1.4, -7]]) dot(ctx, x, y, 0.55, '#9a6ad0');
  for (const [x, y] of [[3.6, -5.4], [4.6, -4.8]]) dot(ctx, x, y, 0.65, '#ff4040');
  poly(ctx, [-4.8, -5.4, -2.2, -8, 0, -5.4, -2.6, -3.2], 'rgba(160,100,220,0.35)', 0, false);
  if (pose.flash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.45)';
    ctx.fillRect(-12, -14, 24, 16);
  }
  ctx.restore();
}

function drawBat(ctx: Ctx, pose: PersonPose): void {
  ctx.save();
  ctx.scale(pose.facing, 1);
  const flap = Math.sin(pose.t * 18);
  ctx.translate(0, -9 + Math.sin(pose.t * 5) * 0.8);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(-0.5 + flap * 0.55);
    poly(ctx, [1.4, 0, 8, -3, 9, 1, 6, 0.6, 5.4, 3, 3.2, 1.4, 1.4, 3], '#4a3a5a', 0.7, true);
    ctx.restore();
  }
  ell(ctx, 0, 0, 2.2, 2.8, '#5a4a6a', 0.7);
  poly(ctx, [-1.8, -2, -2.6, -4.6, -0.6, -2.6], '#5a4a6a', 0.5);
  poly(ctx, [1.8, -2, 2.6, -4.6, 0.6, -2.6], '#5a4a6a', 0.5);
  dot(ctx, -0.8, -0.6, 0.5, '#ff4040');
  dot(ctx, 0.8, -0.6, 0.5, '#ff4040');
  if (pose.flash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.45)';
    ctx.fillRect(-10, -8, 20, 12);
  }
  ctx.restore();
}

/** Esqueleto reanimado: ossos claros, olhos brilhantes e uma lasca de arma. */
function drawSkeleton(ctx: Ctx, pose: PersonPose): void {
  ctx.save();
  ctx.scale(pose.facing, 1);
  const s = Math.sin(pose.walk);
  const bone = '#e8e4d4';
  for (const x of [-1.3, 1.3]) {
    const sw = pose.moving ? Math.sin(pose.walk + (x > 0 ? Math.PI : 0)) * 1.9 : 0;
    limb(ctx, x, -5.6, x + sw, -0.8, bone, 1.3, 0.55);
  }
  rbox(ctx, -3, -11.4, 6, 6, 1.2, '#d8d4c0', 0.7);
  for (const y of [-10, -8.4, -6.8]) lin(ctx, -2.4, y, 2.4, y, '#8a8672', 0.5);
  lin(ctx, 0, -11.4, 0, -5.6, '#8a8672', 0.5);
  const sw2 = pose.fighting ? Math.sin(pose.t * 14) * 1.4 : pose.moving ? -0.5 * s : 0;
  limb(ctx, -3, -10.6, -3.4 - sw2, -5.4, bone, 1.2, 0.5);
  limb(ctx, 3, -10.6, 4.6 + sw2, -6.4, bone, 1.2, 0.5);
  lin(ctx, 4.6 + sw2, -6.4, 6 + sw2, -11.4, '#8e939c', 0.9);
  ell(ctx, 0, -14.2, 3.5, 3.6, bone, 0.75);
  rbox(ctx, -2, -12.4, 4, 1.3, 0.4, '#d8d4c0', 0.4, false);
  for (const x of [-1.3, 1.3]) {
    ell(ctx, x, -14.4, 0.95, 1.1, '#201830', 0, false);
    dot(ctx, x, -14.4, 0.45, '#7aff9a');
  }
  if (pose.flash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.45)';
    ctx.fillRect(-12, -24, 24, 26);
  }
  ctx.restore();
}

/** Espírito elemental: chama flutuante com núcleo claro (a cor vem de `look.shirt`). */
function drawWisp(ctx: Ctx, pose: PersonPose): void {
  ctx.save();
  const bob = Math.sin(pose.t * 4) * 1.2;
  const c = pose.held?.color ?? '#7ad8ff';
  ell(ctx, 0, 0, 3.4, 0.9, 'rgba(0,0,0,0.25)', 0, false);
  ctx.globalAlpha = 0.35;
  ell(ctx, 0, -7 + bob, 6.4, 6.4, c, 0, false);
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(0, -3 + bob);
  ctx.bezierCurveTo(-4.4, -6 + bob, -2.4, -11 + bob, 0, -14 + bob);
  ctx.bezierCurveTo(2.4, -11 + bob, 4.4, -6 + bob, 0, -3 + bob);
  ctx.fillStyle = c;
  ctx.fill();
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = OUT;
  ctx.stroke();
  ell(ctx, 0, -7.4 + bob, 1.8, 2.6, '#ffffff', 0, false);
  dot(ctx, -0.9, -8 + bob, 0.4, '#202040');
  dot(ctx, 0.9, -8 + bob, 0.4, '#202040');
  ctx.restore();
}

function drawGolem(ctx: Ctx, pose: PersonPose): void {
  ctx.save();
  ctx.scale(pose.facing * 1.35, 1.35);
  const bob = pose.moving ? Math.abs(Math.sin(pose.walk)) * 0.8 : Math.sin(pose.t * 1.5) * 0.2;
  ctx.translate(0, -bob);
  const rock = (x: number, y: number, rx: number, ry: number, c: string) => {
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const r = 1 + Math.sin(k * 2.7 + x) * 0.12;
      ctx.lineTo(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r);
    }
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, x, y - ry, x, y + ry, shade(c, 1.3), shade(c, 0.75));
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
  };
  rock(-3.4, -2.4, 2.2, 2.4, '#6a6e78');
  rock(3.4, -2.4, 2.2, 2.4, '#6a6e78');
  rock(-5.8, -8.4, 1.8, 3, '#7a7e88');
  rock(5.8, -8.4, 1.8, 3, '#7a7e88');
  rock(0, -8, 4.6, 4.8, '#8a8f98');
  rock(0, -13.4, 3, 2.8, '#9a9fa8');
  for (const x of [-1.2, 1.2]) {
    dot(ctx, x, -13.6, 0.9, '#ffb040');
    dot(ctx, x, -13.6, 0.4, '#fff0b0');
  }
  lin(ctx, -2, -9, 0.6, -6.4, 'rgba(0,0,0,0.35)', 0.5);
  dot(ctx, 1.8, -9.4, 0.7, '#6ad0ff');
  if (pose.flash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.45)';
    ctx.fillRect(-12, -18, 24, 20);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ animais selvagens

export type AnimalArt = 'rabbit' | 'deer' | 'boar' | 'wolf';

export interface AnimalPose {
  facing: 1 | -1;
  walk: number;
  moving: boolean;
  t: number;
  flash: boolean;
}

/** Desenha o animal com os pés em (0, 0), olhando para a direita (espelhado por `facing`). */
export function drawAnimal(ctx: Ctx, kind: AnimalArt, pose: AnimalPose): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.scale(pose.facing, 1);
  const s = Math.sin(pose.walk);
  const breathe = pose.moving ? 0 : Math.sin(pose.t * 2.4) * 0.15;
  if (kind === 'rabbit') {
    const hop = pose.moving ? Math.abs(s) * 2.2 : 0;
    ctx.translate(0, -hop);
    // pernas
    ell(ctx, -2.2, -0.9, 1.9, 1, '#a89478', 0.5);
    ell(ctx, 2.4, -0.7, 1.2, 0.8, '#b8a488', 0.5);
    // cauda
    dot(ctx, -3.9, -3.8, 1.3, '#f4efe6');
    // corpo
    ell(ctx, -0.2, -3.2 + breathe, 3.6, 2.5, '#b8a488', 0.7);
    ell(ctx, 0.4, -2.2, 2.2, 1.2, '#d8ccb4', 0.3, false);
    // cabeça e orelhas
    const earWig = Math.sin(pose.t * 3) * 0.12;
    for (const [ex, ea] of [[2.4, -0.15], [3.9, 0.1]] as const) {
      ctx.save();
      ctx.translate(ex, -5.8);
      ctx.rotate(ea + earWig);
      ell(ctx, 0, -2, 0.9, 2.6, '#b8a488', 0.5);
      ell(ctx, 0, -2, 0.4, 1.9, '#f0b8b8', 0.2, false);
      ctx.restore();
    }
    ell(ctx, 3.4, -4.6 + breathe, 2, 1.8, '#c4b094', 0.7);
    dot(ctx, 4.1, -4.9 + breathe, 0.5, '#2a2030');
    dot(ctx, 5.2, -4.2 + breathe, 0.4, '#e08080');
  } else if (kind === 'deer') {
    const leg = (x: number, ph: number, c: string) => {
      const sw = pose.moving ? Math.sin(pose.walk + ph) * 2.4 : 0;
      const lift = pose.moving ? Math.max(0, -Math.cos(pose.walk + ph)) * 1.2 : 0;
      limb(ctx, x, -7, x + sw, -0.8 - lift, c, 1.1, 0.5);
      dot(ctx, x + sw, -0.6 - lift, 0.8, '#3a2a1a');
    };
    leg(-3.4, Math.PI, '#8a5e2e');
    leg(3.2, 0, '#8a5e2e');
    // cauda
    ell(ctx, -5.2, -8.6, 1, 1.4, '#f4efe6', 0.4);
    ell(ctx, 0, -8.2 + breathe, 5.4, 2.9, '#b07a3c', 0.8);
    ell(ctx, 0.4, -6.9, 3.8, 1.2, '#e0c89c', 0.3, false);
    for (const [x, y] of [[-2.6, -9.2], [-0.4, -9.8], [2, -9.4], [-1.4, -8]] as const) dot(ctx, x, y, 0.35, '#f4efe6');
    leg(-2.6, 0, '#a06c34');
    leg(4.2, Math.PI, '#a06c34');
    // pescoço e cabeça
    limb(ctx, 3.8, -9.6 + breathe, 5.8, -13.6, '#b07a3c', 2.2, 0.7);
    ell(ctx, 6.8, -14.2 + breathe, 2.1, 1.5, '#b88444', 0.7);
    ell(ctx, 8.4, -13.6 + breathe, 0.8, 0.6, '#3a2a1a', 0.3, false);
    dot(ctx, 6.9, -14.6 + breathe, 0.45, '#2a2030');
    ell(ctx, 5.2, -15.2 + breathe, 0.5, 1.2, '#a06c34', 0.4);
    // galhada
    for (const [dx, a] of [[0, -0.25], [1.2, 0.15]] as const) {
      lin(ctx, 6 + dx, -15.4 + breathe, 5.6 + dx + a * 4, -19 + breathe, '#e8dcc0', 0.5);
      lin(ctx, 5.8 + dx + a * 2, -17 + breathe, 7.2 + dx, -18.4 + breathe, '#e8dcc0', 0.4);
    }
  } else if (kind === 'wolf') {
    // Lobo espectral: corpo cinza-azulado com brilho e cauda longa.
    const leg = (x: number, ph: number, c: string) => {
      const sw = pose.moving ? Math.sin(pose.walk + ph) * 2.4 : 0;
      limb(ctx, x, -5, x + sw, -0.6, c, 1.2, 0.5);
    };
    leg(-3.6, Math.PI, '#6a78a0');
    leg(3.6, 0, '#6a78a0');
    ctx.save();
    ctx.translate(-5.4, -7);
    ctx.rotate(-0.6 + Math.sin(pose.t * 5) * 0.2);
    ell(ctx, -1.6, 0, 3.2, 1.2, '#8a98c0', 0.6);
    ctx.restore();
    ell(ctx, 0, -6.6 + breathe, 5.6, 2.8, '#8a98c0', 0.8);
    leg(-1.6, 0, '#7a88b0');
    leg(4.6, Math.PI, '#7a88b0');
    ell(ctx, 6, -8 + breathe, 2.6, 2.2, '#9aa8d0', 0.8);
    poly(ctx, [5.2, -9.8 + breathe, 5.6, -12 + breathe, 6.8, -10 + breathe], '#7a88b0', 0.5);
    poly(ctx, [7.4, -7.6 + breathe, 9.6, -7 + breathe, 7.8, -6 + breathe], '#b8c4e8', 0.5);
    dot(ctx, 6.8, -8.4 + breathe, 0.5, '#7affff');
  } else {
    const leg = (x: number, ph: number) => {
      const sw = pose.moving ? Math.sin(pose.walk + ph) * 1.8 : 0;
      limb(ctx, x, -3.4, x + sw, -0.6, '#4a3626', 1.5, 0.5);
    };
    leg(-3.2, Math.PI);
    leg(3.2, 0);
    // rabo
    lin(ctx, -5, -6, -6.6, -7.4, '#4a3626', 0.7);
    ell(ctx, 0, -5.4 + breathe, 5.4, 3.5, '#6a5040', 0.8);
    // cerdas no dorso
    for (let k = -3; k <= 3; k += 1.5) lin(ctx, k, -8.6 + breathe, k + 0.4, -10 + breathe, '#3a2a1c', 0.6);
    leg(-1.6, 0);
    leg(4.4, Math.PI);
    // cabeça com focinho e presas
    ell(ctx, 5.4, -5 + breathe, 2.7, 2.5, '#76584a', 0.8);
    ell(ctx, 7.8, -4.4 + breathe, 1.5, 1.2, '#b88a7a', 0.6);
    dot(ctx, 8.4, -4.6 + breathe, 0.3, '#2a2030');
    poly(ctx, [7.2, -3.4 + breathe, 8, -2.2 + breathe, 6.6, -3 + breathe], '#f4efe6', 0.4);
    dot(ctx, 5.4, -6 + breathe, 0.5, '#2a2030');
    poly(ctx, [3.8, -7.2 + breathe, 4.6, -8.8 + breathe, 5.6, -7.2 + breathe], '#5a4030', 0.5);
  }
  if (pose.flash) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.5)';
    ctx.fillRect(-12, -22, 26, 24);
  }
  ctx.restore();
}
