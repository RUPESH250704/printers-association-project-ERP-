import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

function buildPetalTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255, 236, 205, 1)');
    gradient.addColorStop(0.4, 'rgba(228, 184, 128, 0.7)');
    gradient.addColorStop(1, 'rgba(228, 184, 128, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
}

function buildMandapArch() {
    const group = new THREE.Group();
    const material = new THREE.LineBasicMaterial({ color: 0xd4a574, transparent: true, opacity: 0.32 });
    const segments = 64;
    const makeArch = (width, height, depth) => {
        const points = [];
        for (let index = 0; index <= segments; index += 1) {
            const angle = Math.PI - (index / segments) * Math.PI;
            points.push(new THREE.Vector3(Math.cos(angle) * width, Math.sin(angle) * height + 0.4, depth));
        }
        return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
    };

    group.add(makeArch(5.2, 3.6, 0));
    group.add(makeArch(4.7, 3.2, -0.4));
    [-5.2, 5.2].forEach((x) => {
        const points = [new THREE.Vector3(x, 0.4, 0), new THREE.Vector3(x, -3.6, 0)];
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
    });
    return group;
}

export default function WeddingCeremonyScene({ className }) {
    const containerRef = useRef(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return undefined;

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        const arch = buildMandapArch();
        const clock = new THREE.Clock();
        const petalCount = 260;
        const positions = new Float32Array(petalCount * 3);
        const speeds = new Float32Array(petalCount);

        camera.position.set(0, 0.5, 11);
        renderer.setClearColor(0x000000, 0);
        container.appendChild(renderer.domElement);
        scene.add(arch);

        for (let index = 0; index < petalCount; index += 1) {
            positions[index * 3] = (Math.random() - 0.5) * 22;
            positions[index * 3 + 1] = (Math.random() - 0.5) * 14;
            positions[index * 3 + 2] = (Math.random() - 0.5) * 10;
            speeds[index] = 0.15 + Math.random() * 0.35;
        }

        const petalGeometry = new THREE.BufferGeometry();
        petalGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const petalMaterial = new THREE.PointsMaterial({
            size: 0.16,
            map: buildPetalTexture(),
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const petals = new THREE.Points(petalGeometry, petalMaterial);
        scene.add(petals);

        const resize = () => {
            const { clientWidth, clientHeight } = container;
            if (!clientWidth || !clientHeight) return;
            camera.aspect = clientWidth / clientHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(clientWidth, clientHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        };
        const animate = () => {
            const elapsed = clock.getElapsedTime();
            const positionAttribute = petalGeometry.attributes.position;
            if (!reducedMotion) {
                for (let index = 0; index < petalCount; index += 1) {
                    let y = positionAttribute.getY(index) + speeds[index] * 0.01;
                    if (y > 7) y = -7;
                    positionAttribute.setY(index, y);
                    positionAttribute.setX(index, positionAttribute.getX(index) + Math.sin(elapsed * 0.3 + index) * 0.0015);
                }
                positionAttribute.needsUpdate = true;
                arch.rotation.y = Math.sin(elapsed * 0.05) * 0.05;
            }
            renderer.render(scene, camera);
            frameId = requestAnimationFrame(animate);
        };

        let frameId;
        resize();
        window.addEventListener('resize', resize);
        animate();

        return () => {
            cancelAnimationFrame(frameId);
            window.removeEventListener('resize', resize);
            petalGeometry.dispose();
            petalMaterial.map.dispose();
            petalMaterial.dispose();
            arch.children.forEach((line) => {
                line.geometry.dispose();
                line.material.dispose();
            });
            renderer.dispose();
            if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
        };
    }, []);

    return <div ref={containerRef} className={className} aria-hidden="true" />;
}
