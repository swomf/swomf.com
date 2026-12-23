import Matter from "matter-js";

const { Bodies, Body, Composite, Engine, Events, Runner } = Matter;

// sorry for hungarian
// VBU --> view box units
// PS --> per sec

const WALL_VBU = 200; // thick to prevent noclip
const TICKRATE = 120; // 120 ticks in a second

// 5x more friction than matter.js default
const FRICTION = 0.1 * 5;
// default restitution (fraction of speed kept after a hit)
// is 0, but that wouldnt be bouncy. we want the funny
const RESTITUTION = 0.5;

// how far the blast can be from the middle of his torso
const BLAST_IMPULSE_RANDOM_OFFSET_VBU = 13; // 26x26 square
const LAUNCH_SPEED_VBUPS = [640, 1060];
// wrt the blast boom, we turn the "outward direction"
// by a random angle up to 0.5 rad (30 deg ish)
const LAUNCH_SPREAD_RAD = 0.5;
// extra upward kick
const LAUNCH_EXTRA_UPWARD_VBUPS = 270;
const MAX_SPIN_RADPS = 21; // 3-ish turns per second

const random = (min, max) => min + Math.random() * (max - min);

// regardless of tickrate, matter's velocity
// uses "wrt 1/60 sec"
const toMatterSpeed = (speed) => speed / 60;

function createWalls({ width, height }) {
  const options = {
    isStatic: true,
    friction: FRICTION,
    restitution: RESTITUTION,
  };
  const wall = (x, y, w, h) => Bodies.rectangle(x, y, w, h, options);
  const middleX = width / 2;
  const middleY = height / 2;
  const longX = width + 2 * WALL_VBU;
  const longY = height + 2 * WALL_VBU;
  return [
    wall(middleX, -WALL_VBU / 2, longX, WALL_VBU),
    wall(middleX, height + WALL_VBU / 2, longX, WALL_VBU),
    wall(-WALL_VBU / 2, middleY, WALL_VBU, longY),
    wall(width + WALL_VBU / 2, middleY, WALL_VBU, longY),
  ];
}

// a "piece" is
// - one of his svg elements
// - its physics body (a rounded rectangle)
// - a draw() that moves the element to match the body
function createPiece(el, matrix) {
  const svgScale = matrix.a; // we scale evenly
  const [x1, y1, x2, y2, r] = el.dataset.hitbox.split(" ").map(Number);
  const centerX = (x1 + x2) / 2;
  const centerY = (y1 + y2) / 2;
  const startX = centerX * svgScale + matrix.e;
  const startY = centerY * svgScale + matrix.f;
  const startAngle = Math.atan2(y2 - y1, x2 - x1);
  const radius = r * svgScale;
  const length = Math.hypot(x2 - x1, y2 - y1) * svgScale;

  const body = Bodies.rectangle(
    startX,
    startY,
    length + 2 * radius,
    2 * radius,
    {
      angle: startAngle,
      chamfer: { radius }, // roundifying
      friction: FRICTION,
      frictionAir: 0,
    },
  );

  function draw() {
    const x = (body.position.x - startX) / svgScale;
    const y = (body.position.y - startY) / svgScale;
    const degrees = ((body.angle - startAngle) * 180) / Math.PI;
    el.setAttribute(
      "transform",
      `translate(${x} ${y}) rotate(${degrees} ${centerX} ${centerY})`,
    );
  }
  return { el, body, draw };
}

function launch(body, blastX, blastY) {
  const { x, y } = body.position;
  const direction =
    Math.atan2(y - blastY, x - blastX) +
    random(-LAUNCH_SPREAD_RAD, LAUNCH_SPREAD_RAD);
  const speed = random(...LAUNCH_SPEED_VBUPS);
  Body.setVelocity(body, {
    x: toMatterSpeed(Math.cos(direction) * speed),
    y: toMatterSpeed(Math.sin(direction) * speed - LAUNCH_EXTRA_UPWARD_VBUPS),
  });
  Body.setAngularVelocity(
    body,
    toMatterSpeed(random(-MAX_SPIN_RADPS, MAX_SPIN_RADPS)),
  );
}

// explode returns a function that stops the exploding animation
function explode(elements, matrix, viewBox) {
  const pieces = elements.map((el) => createPiece(el, matrix));
  const bodies = pieces.map(({ body }) => body);
  const engine = Engine.create({ enableSleeping: true });
  Composite.add(engine.world, [...createWalls(viewBox), ...bodies]);

  const torso = pieces.find(({ el }) => el.dataset.name === "torso").body;
  const blastX =
    torso.position.x +
    random(-BLAST_IMPULSE_RANDOM_OFFSET_VBU, BLAST_IMPULSE_RANDOM_OFFSET_VBU);
  const blastY =
    torso.position.y +
    random(-BLAST_IMPULSE_RANDOM_OFFSET_VBU, BLAST_IMPULSE_RANDOM_OFFSET_VBU);
  for (const body of bodies) launch(body, blastX, blastY);

  const runner = Runner.create({ delta: 1000 / TICKRATE });
  const stopExplosion = () => Runner.stop(runner);
  Events.on(runner, "afterTick", () => {
    for (const piece of pieces) piece.draw();
    if (bodies.every((body) => body.isSleeping)) stopExplosion();
  });
  Runner.run(runner, engine);
  return stopExplosion;
}

export function makeCutelyExplodable(victim) {
  const caption = victim.querySelector(".caption");
  const originalCaption = caption.textContent;
  const viewBox = victim.querySelector(".blast-zone").viewBox.baseVal;
  const { matrix } = victim
    .querySelector(".doll")
    .transform.baseVal.consolidate(); // consolidate() puts translate+scale into one matrix (from the svg transform matrix)
  const elements = [...victim.querySelectorAll(".doll > g")];
  let exploded = false;
  let stopExplosion;

  victim.onclick = () => {
    exploded = !exploded;
    if (exploded) {
      stopExplosion = explode(elements, matrix, viewBox);
      caption.textContent = "you monster...";
    } else {
      stopExplosion();
      for (const el of elements) el.removeAttribute("transform");
      caption.textContent = originalCaption;
    }
  };
}
