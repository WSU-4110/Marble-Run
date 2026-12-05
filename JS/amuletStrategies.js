
import * as THREE from 'three';

// Creates the protective shield animation around the player's marble
export class ShieldAmuletStrategy {
    constructor() {
        this.group = null;
        this.shield = null;
        this.ring = null;
        this.active = false;
        this.elapsed = 0;
        this.duration = 1.5;
    }

    mount(anchor, scene) {
        this.group = new THREE.Group();

        // Purple glowing shield surrounding the marble
        const shieldGeometry = new THREE.SphereGeometry(0.7, 24, 24);
        const shieldMaterial = new THREE.MeshBasicMaterial({
            color: 0xA855F7,
            transparent: true,
            opacity: 0.35,
            wireframe: true,
        });

        this.shield = new THREE.Mesh(shieldGeometry, shieldMaterial);
        this.group.add(this.shield);

        // Circular ring around the shield
        const ringGeometry = new THREE.TorusGeometry(0.65, 0.025, 8, 48);
        const ringMaterial = new THREE.MeshBasicMaterial({
            color: 0xD8B4FE,
            transparent: true,
            opacity: 0.9,
        });

        this.ring = new THREE.Mesh(ringGeometry, ringMaterial);
        this.ring.rotation.x = Math.PI / 2;
        this.group.add(this.ring);

        this.group.visible = false;
        anchor.add(this.group);
    }

    activate() {
        if (!this.group) return;

        this.active = true;
        this.elapsed = 0;
        this.group.visible = true;
        this.group.scale.set(1, 1, 1);
    }

    deactivate() {
        this.active = false;

        if (this.group) {
            this.group.visible = false;
        }
    }

    update(deltaTime) {
        if (!this.active || !this.group) return;

        this.elapsed += deltaTime;

        if (this.elapsed >= this.duration) {
            this.deactivate();
            return;
        }

        // Make the shield pulse and rotate while protecting the marble
        const pulse = 1 + Math.sin(this.elapsed * 10) * 0.08;
        this.group.scale.set(pulse, pulse, pulse);

        this.shield.material.opacity =
            0.2 + Math.sin(this.elapsed * 10) * 0.15;

        this.ring.rotation.z += deltaTime * 2;
    }
}

// Context that manages the selected Amulet animation strategy
export class AmuletContext {
    constructor(strategy) {
        this.strategy = strategy;
    }

    mount(anchor, scene) {
        this.strategy.mount(anchor, scene);
    }

    activate() {
        this.strategy.activate();
    }

    deactivate() {
        this.strategy.deactivate();
    }

    update(deltaTime) {
        this.strategy.update(deltaTime);
    }
}
