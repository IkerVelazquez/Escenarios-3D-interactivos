
        import * as THREE from 'three';

        import Stats from 'three/addons/libs/stats.module.js';

        import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
        import { Octree } from 'three/addons/math/Octree.js';
        import { OctreeHelper } from 'three/addons/helpers/OctreeHelper.js';

        import { Capsule } from 'three/addons/math/Capsule.js';

        import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

        const timer = new THREE.Timer();
        timer.connect(document);

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x88ccee);
        scene.fog = new THREE.Fog(0x88ccee, 0, 50);

        const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.rotation.order = 'YXZ';

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.35);
        scene.add(ambientLight);

        const container = document.getElementById('container');

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setAnimationLoop(animate);
        renderer.shadowMap.enabled = false;
        renderer.physicallyCorrectLights = false;
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.NoToneMapping;
        container.appendChild(renderer.domElement);

        const stats = new Stats();
        stats.domElement.style.position = 'absolute';
        stats.domElement.style.top = '0px';
        container.appendChild(stats.domElement);

        const GRAVITY = 30;

        const NUM_PROJECTILES = 100;
        const PROJECTILE_SIZE = 0.4;
        const PROJECTILE_RADIUS = PROJECTILE_SIZE / 2;

        const STEPS_PER_FRAME = 5;

        const projectileGeometry = new THREE.BoxGeometry(PROJECTILE_SIZE, PROJECTILE_SIZE, PROJECTILE_SIZE);
        const projectileMaterial = new THREE.MeshLambertMaterial({ color: 0xff6b6b });

        const projectiles = [];
        let projectileIdx = 0;

        for (let i = 0; i < NUM_PROJECTILES; i++) {

            const projectile = new THREE.Mesh(projectileGeometry, projectileMaterial);
            projectile.castShadow = true;
            projectile.receiveShadow = true;

            scene.add(projectile);

            projectiles.push({
                mesh: projectile,
                collider: new THREE.Sphere(new THREE.Vector3(0, -100, 0), PROJECTILE_RADIUS),
                velocity: new THREE.Vector3()
            });

        }

        const worldOctree = new Octree();
const groundMeshes = [];

let playerSpawnPosition = new THREE.Vector3(0, 10, 0); // será actualizado después de cargar el mapa
const playerCollider = new Capsule(new THREE.Vector3(0, 0.35, 0), new THREE.Vector3(0, 1, 0), 0.35);

const playerVelocity = new THREE.Vector3();
const playerDirection = new THREE.Vector3();
let playerModel = null;
let isFreeCamera = false;
const freeCameraVelocity = new THREE.Vector3();
const savedPlayerRotation = new THREE.Euler(0, 0, 0, 'YXZ');
const playerLight = new THREE.PointLight(0xffffff, 0.8, 18, 2);
playerLight.position.set(0, 2, 0);
scene.add(playerLight);
        let playerOnFloor = false;
        let mouseTime = 0;

        function applySRGBEncoding(material) {

            if (! material) return;

            const materials = Array.isArray(material) ? material : [material];

            materials.forEach(materialItem => {

                ['map', 'emissiveMap', 'lightMap', 'aoMap'].forEach(prop => {

                    if (materialItem[prop]) {

                        materialItem[prop].encoding = THREE.sRGBEncoding;
                        materialItem[prop].needsUpdate = true;

                    }

                });

            });

        }

        const keyStates = {};

        const vector1 = new THREE.Vector3();
        const vector2 = new THREE.Vector3();
        const vector3 = new THREE.Vector3();

        document.addEventListener('keydown', (event) => {

            if (event.code === 'KeyP') {

                toggleFreeCamera();
                return;

            }

            keyStates[event.code] = true;

        });

        document.addEventListener('keyup', (event) => {

            keyStates[event.code] = false;

        });

        container.addEventListener('mousedown', () => {

            document.body.requestPointerLock();

            mouseTime = performance.now();

        });

        document.addEventListener('mouseup', () => {

            if (document.pointerLockElement !== null) throwProjectile();

        });

        document.body.addEventListener('mousemove', (event) => {

            if (document.pointerLockElement === document.body) {

                camera.rotation.y -= event.movementX / 500;
                camera.rotation.x -= event.movementY / 500;

            }

        });

        window.addEventListener('resize', onWindowResize);

        function onWindowResize() {

            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);

        }

        function throwProjectile() {

            const projectile = projectiles[projectileIdx];

            camera.getWorldDirection(playerDirection);

            projectile.collider.center.copy(playerCollider.end).addScaledVector(playerDirection, playerCollider.radius * 1.5);

            // throw with more force if we hold the button longer, and if we move forward

            const impulse = 15 + 30 * (1 - Math.exp((mouseTime - performance.now()) * 0.001));

            projectile.velocity.copy(playerDirection).multiplyScalar(impulse);
            projectile.velocity.addScaledVector(playerVelocity, 2);

            projectileIdx = (projectileIdx + 1) % projectiles.length;

        }

        function playerCollisions() {

            const result = worldOctree.capsuleIntersect(playerCollider);

            playerOnFloor = false;

            if (result) {

                // determine if the surface we bumped into is something we can stand on

                playerOnFloor = result.normal.y >= 0.15; // allow slopes up to ~81° but ignore sheer vertical walls

                if (!playerOnFloor) {

                    playerVelocity.addScaledVector(result.normal, - result.normal.dot(playerVelocity));

                }

                if (result.depth >= 1e-10) {

                    playerCollider.translate(result.normal.multiplyScalar(result.depth));

                }

            }

        }

        function updateFreeCamera(deltaTime) {

            const speedDelta = deltaTime * 20;

            if (keyStates['KeyW']) {

                camera.position.add(getForwardVector().multiplyScalar(speedDelta));

            }

            if (keyStates['KeyS']) {

                camera.position.add(getForwardVector().multiplyScalar(- speedDelta));

            }

            if (keyStates['KeyA']) {

                camera.position.add(getSideVector().multiplyScalar(- speedDelta));

            }

            if (keyStates['KeyD']) {

                camera.position.add(getSideVector().multiplyScalar(speedDelta));

            }

            if (keyStates['KeyR']) {

                camera.position.y += speedDelta;

            }

            if (keyStates['KeyF']) {

                camera.position.y -= speedDelta;

            }

        }

        function toggleFreeCamera() {

            isFreeCamera = ! isFreeCamera;

            if (isFreeCamera) {

                savedPlayerRotation.copy(camera.rotation);
                const playerCenter = new THREE.Vector3().addVectors(playerCollider.start, playerCollider.end).multiplyScalar(0.5);
                camera.position.copy(playerCenter).add(new THREE.Vector3(0, 3, 8));
                camera.lookAt(playerCenter);

            } else {

                camera.position.copy(playerCollider.end);
                camera.rotation.copy(savedPlayerRotation);

            }

        }

        function updatePlayer(deltaTime) {

            let damping = Math.exp(- 4 * deltaTime) - 1;

            if (!playerOnFloor) {

                playerVelocity.y -= GRAVITY * deltaTime;

                // small air resistance
                damping *= 0.1;

            }

            playerVelocity.addScaledVector(playerVelocity, damping);

            const deltaPosition = playerVelocity.clone().multiplyScalar(deltaTime);
            playerCollider.translate(deltaPosition);

            playerCollisions();

            if (! isFreeCamera) {

                camera.position.copy(playerCollider.end);

            }

            if (playerModel) {

                const playerCenter = new THREE.Vector3().addVectors(playerCollider.start, playerCollider.end).multiplyScalar(0.5);
                playerModel.position.copy(playerCenter);
                playerModel.position.y -= 0.45;

                if (! isFreeCamera) {

                    playerModel.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), camera.rotation.y + Math.PI);

                }

            }

            playerLight.position.copy(isFreeCamera ? camera.position : playerCollider.end);

        }

        function playerProjectileCollision(projectile) {

            const center = vector1.addVectors(playerCollider.start, playerCollider.end).multiplyScalar(0.5);

            const projectile_center = projectile.collider.center;

            const r = playerCollider.radius + projectile.collider.radius;
            const r2 = r * r;

            // approximation: player = 3 spheres

            for (const point of [playerCollider.start, playerCollider.end, center]) {

                const d2 = point.distanceToSquared(projectile_center);

                if (d2 < r2) {

                    const normal = vector1.subVectors(point, projectile_center).normalize();
                    const v1 = vector2.copy(normal).multiplyScalar(normal.dot(playerVelocity));
                    const v2 = vector3.copy(normal).multiplyScalar(normal.dot(projectile.velocity));

                    playerVelocity.add(v2).sub(v1);
                    projectile.velocity.add(v1).sub(v2);

                    const d = (r - Math.sqrt(d2)) / 2;
                    projectile_center.addScaledVector(normal, - d);

                }

            }

        }

        function projectilesCollisions() {

            for (let i = 0, length = projectiles.length; i < length; i++) {

                const p1 = projectiles[i];

                for (let j = i + 1; j < length; j++) {

                    const p2 = projectiles[j];

                    const d2 = p1.collider.center.distanceToSquared(p2.collider.center);
                    const r = p1.collider.radius + p2.collider.radius;
                    const r2 = r * r;

                    if (d2 < r2) {

                        const normal = vector1.subVectors(p1.collider.center, p2.collider.center).normalize();
                        const v1 = vector2.copy(normal).multiplyScalar(normal.dot(p1.velocity));
                        const v2 = vector3.copy(normal).multiplyScalar(normal.dot(p2.velocity));

                        p1.velocity.add(v2).sub(v1);
                        p2.velocity.add(v1).sub(v2);

                        const d = (r - Math.sqrt(d2)) / 2;

                        p1.collider.center.addScaledVector(normal, d);
                        p2.collider.center.addScaledVector(normal, - d);

                    }

                }

            }

        }

        function updateProjectiles(deltaTime) {

            projectiles.forEach(projectile => {

                projectile.collider.center.addScaledVector(projectile.velocity, deltaTime);

                const result = worldOctree.sphereIntersect(projectile.collider);

                if (result) {

                    projectile.velocity.addScaledVector(result.normal, - result.normal.dot(projectile.velocity) * 1.5);
                    projectile.collider.center.add(result.normal.multiplyScalar(result.depth));

                } else {

                    projectile.velocity.y -= GRAVITY * deltaTime;

                }

                const damping = Math.exp(- 1.5 * deltaTime) - 1;
                projectile.velocity.addScaledVector(projectile.velocity, damping);

                playerProjectileCollision(projectile);

            });

            projectilesCollisions();

            for (const projectile of projectiles) {

                projectile.mesh.position.copy(projectile.collider.center);

            }

        }

        function getForwardVector() {

            camera.getWorldDirection(playerDirection);
            playerDirection.y = 0;
            playerDirection.normalize();

            return playerDirection;

        }

        function getSideVector() {

            camera.getWorldDirection(playerDirection);
            playerDirection.y = 0;
            playerDirection.normalize();
            playerDirection.cross(camera.up);

            return playerDirection;

        }

        function getGroundHeightAt(position, maxDistance = 50) {

            const raycaster = new THREE.Raycaster();
            const origin = new THREE.Vector3(position.x, position.y + maxDistance, position.z);
            const direction = new THREE.Vector3(0, -1, 0);
            raycaster.set(origin, direction);

            const intersects = raycaster.intersectObjects(groundMeshes, true);

            if (intersects.length > 0) {

                return intersects[0].point.y;

            }

            return null;

        }

        function spawnPlayer(position = playerSpawnPosition) {

            const safePosition = position.clone();
            const groundY = getGroundHeightAt(safePosition, 50);

            if (groundY !== null) {

                safePosition.y = groundY + 1.4;

            }

            playerCollider.start.copy(safePosition);
            playerCollider.end.copy(safePosition).add(new THREE.Vector3(0, 0.65, 0));
            playerVelocity.set(0, 0, 0);

            if (! isFreeCamera) {

                camera.position.copy(playerCollider.end);
                camera.rotation.set(0, 0, 0);

            }

            if (playerModel) {

                const playerCenter = new THREE.Vector3().addVectors(playerCollider.start, playerCollider.end).multiplyScalar(0.5);
                playerModel.position.copy(playerCenter);
                playerModel.position.y -= 0.45;

            }

        }

        function controls(deltaTime) {

            if (isFreeCamera) {

                const speedDelta = deltaTime * 20;

                if (keyStates['KeyW']) {

                    camera.position.add(getForwardVector().multiplyScalar(speedDelta));

                }

                if (keyStates['KeyS']) {

                    camera.position.add(getForwardVector().multiplyScalar(- speedDelta));

                }

                if (keyStates['KeyA']) {

                    camera.position.add(getSideVector().multiplyScalar(- speedDelta));

                }

                if (keyStates['KeyD']) {

                    camera.position.add(getSideVector().multiplyScalar(speedDelta));

                }

                if (keyStates['KeyR']) {

                    camera.position.y += speedDelta;

                }

                if (keyStates['KeyF']) {

                    camera.position.y -= speedDelta;

                }

                return;

            }

            // gives a bit of air control
            const speedDelta = deltaTime * (playerOnFloor ? 25 : 8);

            if (keyStates['KeyW']) {

                playerVelocity.add(getForwardVector().multiplyScalar(speedDelta));

            }

            if (keyStates['KeyS']) {

                playerVelocity.add(getForwardVector().multiplyScalar(- speedDelta));

            }

            if (keyStates['KeyA']) {

                playerVelocity.add(getSideVector().multiplyScalar(- speedDelta));

            }

            if (keyStates['KeyD']) {

                playerVelocity.add(getSideVector().multiplyScalar(speedDelta));

            }

            if (playerOnFloor) {

                if (keyStates['Space']) {

                    playerVelocity.y = 15;

                }

            }

        }


                // Detectar si estamos en GitHub Pages
const isGitHub = window.location.hostname.includes('github.io');

// Ruta dinámica para local y GitHub Pages
const BASE_PATH = isGitHub
    ? '/3js-interactivos/assets/models/gltf/'
    : './assets/models/gltf/';

// Crear loader
const loader = new GLTFLoader().setPath(BASE_PATH);
const fbxLoader = new FBXLoader().setPath(BASE_PATH);

// Cargar mapa
loader.load('thunderclap_temple.glb', (gltf) => {

    scene.add(gltf.scene);

    worldOctree.fromGraphNode(gltf.scene);

    gltf.scene.traverse(child => {

        if (child.isLight) {

            if (child.parent) child.parent.remove(child);
            return;

        }

        if (child.isMesh) {

            child.castShadow = true;
            child.receiveShadow = true;
            groundMeshes.push(child);

            if (child.material) {

                const materials = Array.isArray(child.material) ? child.material : [child.material];

                materials.forEach(material => {

                    if (material.map) {

                        material.map.anisotropy = 4;

                    }

                    applySRGBEncoding(material);

                });

            }

        }

    });
        const helper = new OctreeHelper(worldOctree);
        helper.visible = false;
        scene.add(helper);

        // Calcular los límites del mapa para encontrar punto de spawn seguro
        const mapBounds = new THREE.Box3().setFromObject(gltf.scene);
        const mapCenter = mapBounds.getCenter(new THREE.Vector3());
        const mapSize = mapBounds.getSize(new THREE.Vector3());
        
        // Establecer nuevo punto de spawn en el centro del mapa
        playerSpawnPosition.copy(mapCenter);
        playerSpawnPosition.y = mapBounds.max.y; // Colocar arriba para que raycast encuentre el suelo
        
        console.log('Mapa cargado:');
        console.log('Centro:', mapCenter);
        console.log('Tamaño:', mapSize);
        console.log('Posición de spawn:', playerSpawnPosition);

        // GUI Debug
        const gui = new GUI({ width: 200 });

        gui.add({ debug: false }, 'debug')
            .onChange(function (value) {

                helper.visible = value;

            });

        spawnPlayer();

    // Cargar modelo de jugador
    fbxLoader.load('Teto.fbx', (object) => {

        object.traverse(child => {

            if (child.isLight) {

                if (child.parent) child.parent.remove(child);
                return;

            }

            if (child.isMesh) {

                child.castShadow = true;
                child.receiveShadow = true;

            }

        });

        const box = new THREE.Box3().setFromObject(object);
        const size = box.getSize(new THREE.Vector3()).length();
        const scale = size > 0 ? 2 / size : 1;
        object.scale.setScalar(scale);

        object.position.y -= (box.getSize(new THREE.Vector3()).y / 2) * scale;
        object.rotation.y = Math.PI;

        playerModel = object;
        scene.add(playerModel);

        spawnPlayer();

    },
    (xhr) => {

        console.log(`Modelo Teto cargando: ${(xhr.loaded / xhr.total * 100).toFixed(2)}%`);

    },
    (error) => {

        console.error('Error cargando Teto.fbx:', error);

    });

},
// Progress
(xhr) => {

    console.log(`Modelo cargando: ${(xhr.loaded / xhr.total * 100).toFixed(2)}%`);

},
// Error
(error) => {

    console.error('Error cargando el modelo GLB:', error);

});

        function teleportPlayerIfOob() {

            if (camera.position.y <= - 25) {

                spawnPlayer();

            }

        }


        function animate() {

            timer.update();

            const deltaTime = Math.min(0.05, timer.getDelta()) / STEPS_PER_FRAME;

            // we look for collisions in substeps to mitigate the risk of
            // an object traversing another too quickly for detection.

            for (let i = 0; i < STEPS_PER_FRAME; i++) {

                controls(deltaTime);

                updatePlayer(deltaTime);

                updateProjectiles(deltaTime);

                teleportPlayerIfOob();

            }

            renderer.render(scene, camera);

            stats.update();

        }