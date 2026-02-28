import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function setupControls(camera, renderer, uniforms) {
    // Orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = true;
    controls.minDistance = 2.0;
    controls.maxDistance = 8.0;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.5;

    // Mouse tracking -> world position for blob influence
    const raycaster = new THREE.Raycaster();
    const mouseNDC = new THREE.Vector2(9999, 9999); // start offscreen
    const mousePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const mouseWorld = new THREE.Vector3();

    function onPointerMove(e) {
        const x = e.clientX ?? e.touches?.[0]?.clientX;
        const y = e.clientY ?? e.touches?.[0]?.clientY;
        if (x == null || y == null) return;

        mouseNDC.x = (x / window.innerWidth) * 2 - 1;
        mouseNDC.y = -(y / window.innerHeight) * 2 + 1;

        raycaster.setFromCamera(mouseNDC, camera);
        raycaster.ray.intersectPlane(mousePlane, mouseWorld);
        uniforms.u_mousePos.value.copy(mouseWorld);
    }

    function onPointerLeave() {
        // Move mouse influence far away when cursor leaves
        uniforms.u_mousePos.value.set(9999, 9999, 9999);
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('touchmove', onPointerMove, { passive: true });
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    return controls;
}

export function setAutoRotateSpeed(controls, speed) {
    controls.autoRotateSpeed = speed;
}
