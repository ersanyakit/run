import { Marker, type Map as MapLibre } from 'maplibre-gl';
import { angleDelta, distance } from '../game/streets';
import type { Character, NearbyRunner, RunPose } from './api';
import { sprites, jumpHeight } from './characters';
import jumpPoses from './jump-poses.webp';

const jumpCharacters: Character[] = ['sumo', 'sheikh', 'athlete', 'bald', 'mei', 'blonde', 'noor', 'mali', 'max'];
export const preloadJumpPoses = () => { new Image().src = jumpPoses; };

// Five views mirrored across the forward axis, twelve strides plus idle and jump.
export function drawRunnerSprite(sprite: HTMLElement, heading: number, phase: number, running: boolean, air: number, trick?: Character) {
  const angle = angleDelta(heading);
  const row = Math.round(Math.abs(angle) / (Math.PI / 4));
  const raisedHand = !!trick && air > .1;
  if (trick && raisedHand !== (sprite.dataset.jumpPose === 'true')) {
    sprite.dataset.jumpPose = String(raisedHand);
    sprite.style.backgroundImage = `url("${raisedHand ? jumpPoses : sprites[trick]}")`;
    sprite.style.backgroundSize = raisedHand ? '500% 900%' : '';
  }
  if (raisedHand && trick) {
    sprite.style.backgroundPosition = (row * 25) + '% ' + (jumpCharacters.indexOf(trick) * 12.5) + '%';
  } else {
    const frame = air > .1 ? 13 : running ? Math.floor(phase * 12) : 12;
    sprite.style.backgroundPosition = (frame * 100 / 13) + '% ' + (row * 25) + '%';
  }
  sprite.style.transform = angle < 0 ? 'scaleX(-1)' : '';
}

export class NearbyRunners {
  private present = new Set<string>();
  private players = new Map<string, {
    pose: RunPose;
    marker: Marker;
    body: HTMLSpanElement;
    sprite: HTMLSpanElement;
  }>();

  constructor(private world: MapLibre) {}

  draw(peers: NearbyRunner[], self: RunPose, bearing: number, dt: number) {
    const present = this.present;
    present.clear();
    for (const peer of peers) {
      present.add(peer.id);
      let player = this.players.get(peer.id);
      if (!player) {
        const element = document.createElement('div');
        element.className = 'telegram-map-runner telegram-nearby-runner';
        element.dataset.fallback = 'true';
        element.setAttribute('aria-label', 'Nearby runner');
        const body = document.createElement('span');
        body.className = 'telegram-runner-body';
        const sprite = document.createElement('span');
        sprite.className = 'telegram-avatar-sprite';

        body.append(sprite);
        element.append(body);
        const marker = new Marker({ element }).setLngLat(peer).addTo(this.world);
        player = { pose: { ...peer }, marker, body, sprite };
        this.players.set(peer.id, player);
      }
      const { pose, marker, body, sprite } = player;
      if (sprite.dataset.character !== peer.character || !sprite.style.backgroundImage) {
        sprite.dataset.character = peer.character;
        sprite.style.backgroundImage = `url("${sprites[peer.character] ?? sprites.sumo}")`;
      }
      const blend = 1 - Math.exp(-dt * 13);
      pose.lng += angleDelta((peer.lng - pose.lng) * Math.PI / 180) * 180 / Math.PI * blend;
      pose.lat += (peer.lat - pose.lat) * blend;
      pose.heading += angleDelta(peer.heading - pose.heading) * blend;
      pose.air += (peer.air - pose.air) * blend;
      pose.slide = (pose.slide ?? 0) + ((peer.slide ?? 0) - (pose.slide ?? 0)) * blend;
      marker.setLngLat(pose);
      const gap = distance(self, pose);
      const scale = Math.max(.37, 1 - gap * .01);
      // Keep a close opponent visible when both runners occupy the same lane.
      const nudge = Math.max(0, 1 - gap/6) * (Number(peer.id) % 2 ? -56 : 56);
      body.style.opacity = gap < 6 ? String(.58 + gap*.07) : '1';
      body.style.transform = `translate(${nudge}px,${-pose.air * jumpHeight * scale}px) scale(${scale},${scale * (1-.54*pose.slide)})`;
      drawRunnerSprite(sprite, pose.heading - bearing, performance.now() / 480 % 1, peer.running, pose.air);
    }
    for (const [id, player] of this.players) {
      if (present.has(id)) continue;
      player.marker.remove();
      this.players.delete(id);
    }
  }

  clear() {
    this.players.forEach(player => player.marker.remove());
    this.players.clear();
  }
}
