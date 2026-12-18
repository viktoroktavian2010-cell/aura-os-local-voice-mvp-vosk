import { useEffect, useRef } from 'react';
import type { AuraPhase } from '../../core/events/eventTypes';

type OrbitParticle = {
  angle: number;
  orbit: number;
  verticalScale: number;
  speed: number;
  size: number;
  alpha: number;
  twinkle: number;
  phase: number;
  halo: boolean;
  foreground: boolean;
};

const phaseLabels: Record<AuraPhase, string> = {
  Idle: 'Спокойное ожидание',
  Listening: 'Слушаю',
  Processing: 'Обрабатываю',
  Success: 'Готово',
  Error: 'Ошибка',
  'Breathing In': 'Вдох',
  'Breathing Out': 'Выдох'
};

const ringMultipliers = [1.15, 1.34, 1.58, 1.86] as const;

export function AuraSphereCanvas({
  phase = 'Idle',
  size = 520
}: { phase?: AuraPhase; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(phase);
  const phaseStartedRef = useRef(performance.now());
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (phaseRef.current !== phase) {
      phaseRef.current = phase;
      phaseStartedRef.current = performance.now();
      redrawRef.current?.();
    }
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const particles: OrbitParticle[] = Array.from({ length: 90 }, (_, index) => ({
      angle: Math.random() * Math.PI * 2,
      orbit: .32 + Math.random() * .78,
      verticalScale: .34 + Math.random() * .48,
      speed: .045 + Math.random() * .13,
      size: .65 + Math.random() * 1.75,
      alpha: .2 + Math.random() * .62,
      twinkle: .7 + Math.random() * 1.7,
      phase: Math.random() * Math.PI * 2,
      halo: index % 4 === 0 || Math.random() > .87,
      foreground: index % 3 === 0
    }));

    let width = size;
    let height = size;
    let frame = 0;
    let dpr = 1;
    let pointerX = 0;
    let pointerY = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(120, bounds.width || size);
      height = Math.max(120, bounds.height || size);
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawParticles = (time: number, cx: number, cy: number, coreRadius: number, phaseSpeed: number, foreground: boolean, px: number, py: number) => {
      for (const particle of particles) {
        if (particle.foreground !== foreground) continue;
        const angle = particle.angle + time * particle.speed * phaseSpeed;
        const orbit = coreRadius * (1.15 + particle.orbit);
        const x = cx + Math.cos(angle) * orbit + px * particle.orbit * .9;
        const y = cy + Math.sin(angle * 1.13 + particle.phase) * orbit * particle.verticalScale + py * particle.orbit * .75;
        const shimmer = reducedMotion.matches ? 1 : .62 + .38 * Math.sin(time * particle.twinkle + particle.phase);
        const alpha = Math.max(.08, particle.alpha * shimmer);

        if (particle.halo) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, particle.size * 5.5);
          glow.addColorStop(0, `rgba(255,220,128,${alpha * .48})`);
          glow.addColorStop(1, 'rgba(255,196,76,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, particle.size * 5.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(x, y, particle.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,${Math.round(202 + shimmer * 35)},${Math.round(104 + shimmer * 54)},${alpha})`;
        ctx.shadowColor = particle.halo ? 'rgba(255,219,129,.9)' : 'rgba(226,166,62,.55)';
        ctx.shadowBlur = particle.halo ? 8 : 3;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    };

    const draw = (timestamp: number) => {
      const time = timestamp / 1000;
      const phase = phaseRef.current;
      const elapsed = Math.max(0, timestamp - phaseStartedRef.current);
      const minSide = Math.min(width, height);
      const centerX = width / 2;
      const centerY = height / 2;
      const baseRadius = minSide * .24;
      const isBreathingIn = phase === 'Breathing In';
      const isBreathingOut = phase === 'Breathing Out';
      const isBreathing = isBreathingIn || isBreathingOut;
      const breathProgress = Math.min(1, elapsed / 2000);
      const smoothBreath = breathProgress * breathProgress * (3 - 2 * breathProgress);
      const breathOffset = isBreathingIn ? smoothBreath * .11 : isBreathingOut ? (1 - smoothBreath) * .11 : 0;
      const pulseSpeed = phase === 'Processing' ? 2.3 : phase === 'Listening' ? 1.45 : .82;
      const pulseSize = reducedMotion.matches ? 0 : Math.sin(time * pulseSpeed) * (phase === 'Listening' ? .035 : .018);
      const coreRadius = baseRadius * (1 + pulseSize + breathOffset);
      const phaseSpeed = phase === 'Processing' ? 3.1 : phase === 'Listening' ? 1.75 : isBreathing ? .72 : 1;
      const parallaxAmount = reducedMotion.matches ? 0 : 10;
      const offsetX = pointerX * parallaxAmount;
      const offsetY = pointerY * parallaxAmount;
      const cx = centerX + offsetX;
      const cy = centerY + offsetY;
      const errorStrength = phase === 'Error' ? Math.max(0, 1 - elapsed / 1100) : 0;
      const error = errorStrength > 0;
      const glowStrength = phase === 'Listening' ? .34 : phase === 'Processing' ? .25 : .19;

      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ambient = ctx.createRadialGradient(cx, cy, coreRadius * .72, cx, cy, coreRadius * 2.5);
      if (error) {
        ambient.addColorStop(0, `rgba(209,76,57,${glowStrength * errorStrength})`);
        ambient.addColorStop(.48, `rgba(169,45,34,${.09 * errorStrength})`);
      } else {
        ambient.addColorStop(0, `rgba(255,207,91,${glowStrength})`);
        ambient.addColorStop(.4, 'rgba(215,153,43,.10)');
      }
      ambient.addColorStop(1, 'rgba(95,53,7,0)');
      ctx.fillStyle = ambient;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawParticles(time, cx, cy, coreRadius, phaseSpeed, false, offsetX, offsetY);

      ringMultipliers.forEach((multiplier, index) => {
        const radius = coreRadius * multiplier;
        const flatten = [.3, .22, .36, .27][index];
        const ringSpeed = (phase === 'Processing' ? .72 : phase === 'Listening' ? .34 : .14) * (index % 2 === 0 ? 1 : -.84);
        const rotation = time * ringSpeed * phaseSpeed + index * .51;
        const ringAlpha = [.31, .42, .29, .25][index] * (phase === 'Listening' ? 1.28 : 1);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rotation);
        ctx.beginPath();
        ctx.ellipse(0, 0, radius, radius * flatten, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(226,174,75,${ringAlpha})`;
        ctx.lineWidth = index === 1 ? 1.2 : .85;
        ctx.shadowColor = 'rgba(246,194,83,.46)';
        ctx.shadowBlur = 7;
        ctx.stroke();

        const highlightStart = (time * ringSpeed * 1.7 + index * 1.58) % (Math.PI * 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, radius, radius * flatten, 0, highlightStart, highlightStart + .54 + (index % 2) * .12);
        ctx.strokeStyle = 'rgba(255,232,163,.96)';
        ctx.lineWidth = index === 1 ? 2.1 : 1.45;
        ctx.shadowColor = 'rgba(255,217,120,.98)';
        ctx.shadowBlur = 13;
        ctx.stroke();

        const glintAngle = highlightStart + .53;
        const glintX = Math.cos(glintAngle) * radius;
        const glintY = Math.sin(glintAngle) * radius * flatten;
        ctx.beginPath();
        ctx.arc(glintX, glintY, index === 1 ? 2.1 : 1.45, 0, Math.PI * 2);
        ctx.fillStyle = '#fff2c3';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.restore();
      });

      const corona = ctx.createRadialGradient(cx - coreRadius * .22, cy - coreRadius * .25, coreRadius * .68, cx, cy, coreRadius * 1.62);
      if (error) {
        corona.addColorStop(0, `rgba(255,142,111,${.28 * errorStrength})`);
        corona.addColorStop(.55, `rgba(197,64,47,${.12 * errorStrength})`);
      } else {
        corona.addColorStop(0, 'rgba(255,223,137,.34)');
        corona.addColorStop(.38, 'rgba(226,164,59,.18)');
      }
      corona.addColorStop(1, 'rgba(116,67,12,0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * 1.62, 0, Math.PI * 2);
      ctx.fill();

      const coreGradient = ctx.createRadialGradient(cx - coreRadius * .38, cy - coreRadius * .43, coreRadius * .035, cx + coreRadius * .08, cy + coreRadius * .05, coreRadius * 1.08);
      if (error) {
        coreGradient.addColorStop(0, '#fff4e9');
        coreGradient.addColorStop(.17, '#ffc49d');
        coreGradient.addColorStop(.43, '#db7650');
        coreGradient.addColorStop(.68, '#873a25');
        coreGradient.addColorStop(.88, '#35130f');
        coreGradient.addColorStop(1, '#100807');
      } else {
        coreGradient.addColorStop(0, '#fff9de');
        coreGradient.addColorStop(.17, '#ffe082');
        coreGradient.addColorStop(.45, '#d89b2d');
        coreGradient.addColorStop(.72, '#7d5010');
        coreGradient.addColorStop(.91, '#241706');
        coreGradient.addColorStop(1, '#0b0804');
      }

      ctx.save();
      ctx.shadowColor = error ? `rgba(230,89,63,${.7 * errorStrength})` : `rgba(255,198,73,${phase === 'Listening' ? .62 : .42})`;
      ctx.shadowBlur = coreRadius * (phase === 'Listening' ? .66 : .46);
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
      ctx.fillStyle = coreGradient;
      ctx.fill();
      ctx.restore();

      const rim = ctx.createLinearGradient(cx - coreRadius, cy - coreRadius, cx + coreRadius, cy + coreRadius);
      rim.addColorStop(0, 'rgba(255,239,188,.56)');
      rim.addColorStop(.18, 'rgba(126,83,23,.72)');
      rim.addColorStop(.58, 'rgba(39,27,10,.96)');
      rim.addColorStop(1, 'rgba(8,7,5,.98)');
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * .965, 0, Math.PI * 2);
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(2, coreRadius * .075);
      ctx.shadowColor = 'rgba(7,5,3,.78)';
      ctx.shadowBlur = coreRadius * .09;
      ctx.stroke();
      ctx.restore();

      const light = ctx.createRadialGradient(cx - coreRadius * .4, cy - coreRadius * .43, 0, cx - coreRadius * .4, cy - coreRadius * .43, coreRadius * .53);
      light.addColorStop(0, 'rgba(255,255,229,.78)');
      light.addColorStop(.18, 'rgba(255,242,190,.34)');
      light.addColorStop(1, 'rgba(255,235,164,0)');
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(cx - coreRadius * .4, cy - coreRadius * .43, coreRadius * .53, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx - coreRadius * .3, cy - coreRadius * .54, coreRadius * .19, coreRadius * .055, -.72, 0, Math.PI * 2);
      ctx.fillStyle = error ? 'rgba(255,236,217,.48)' : 'rgba(255,250,221,.54)';
      ctx.shadowColor = error ? 'rgba(255,195,151,.95)' : 'rgba(255,237,180,.95)';
      ctx.shadowBlur = coreRadius * .12;
      ctx.fill();
      ctx.restore();

      if (phase === 'Success' && elapsed < 1350) {
        const wave = elapsed / 1350;
        const waveRadius = coreRadius * (1.1 + wave * 2.2);
        ctx.beginPath();
        ctx.arc(cx, cy, waveRadius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,224,133,${(1 - wave) * .76})`;
        ctx.lineWidth = 2.5 * (1 - wave) + .35;
        ctx.shadowColor = 'rgba(255,215,104,.84)';
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      drawParticles(time, cx, cy, coreRadius, phaseSpeed, true, offsetX, offsetY);
      ctx.shadowBlur = 0;
    };

    const tick = (timestamp: number) => {
      pointerX += (targetPointerX - pointerX) * .055;
      pointerY += (targetPointerY - pointerY) * .055;
      draw(timestamp);
      if (!reducedMotion.matches) frame = window.requestAnimationFrame(tick);
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reducedMotion.matches) return;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      targetPointerX = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - .5) * 2));
      targetPointerY = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - .5) * 2));
    };
    const resetPointer = () => {
      targetPointerX = 0;
      targetPointerY = 0;
    };

    resize();
    redrawRef.current = () => draw(performance.now());
    draw(performance.now());
    if (!reducedMotion.matches) frame = window.requestAnimationFrame(tick);

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reducedMotion.matches) draw(performance.now());
    });
    resizeObserver.observe(canvas);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', resetPointer);

    const handleMotionChange = () => {
      window.cancelAnimationFrame(frame);
      if (reducedMotion.matches) {
        pointerX = 0;
        pointerY = 0;
        targetPointerX = 0;
        targetPointerY = 0;
        draw(performance.now());
      } else {
        frame = window.requestAnimationFrame(tick);
      }
    };
    reducedMotion.addEventListener('change', handleMotionChange);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', resetPointer);
      reducedMotion.removeEventListener('change', handleMotionChange);
      redrawRef.current = null;
    };
  }, [size]);

  const label = `Золотое ядро Aura: ${phaseLabels[phase]}`;
  return (
    <div className="aura-sphere-wrapper">
      <figure className="aura-sphere" aria-label={label}>
        <canvas ref={canvasRef} role="img" aria-label={label} />
      </figure>
    </div>
  );
}
