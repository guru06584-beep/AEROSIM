import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useSimStore } from '../store/useSimStore';
import { getAirport } from '../data/airports';
import type { Airport } from '../types';
import { v } from '../algorithms/geometry';

/**
 * Lightweight 3D view of the same airport data used by the 2D map.
 * Runways, taxiway centrelines, pavements, buildings and live aircraft are all
 * generated from the shared airport object — there is no second dataset.
 */
function buildScene(airport: Airport): { scene: THREE.Scene; aircraftGroup: THREE.Group; disposer: () => void } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05080f');
  scene.fog = new THREE.Fog('#05080f', 6000, 22000);

  const disposer: (() => void)[] = [];
  const dispose = () => disposer.forEach((fn) => fn());

  const hemi = new THREE.HemisphereLight('#9fc8ff', '#0a1220', 0.9);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight('#dfe9ff', 1.1);
  dir.position.set(-3000, 4000, 2500);
  scene.add(dir);

  const bounds = airport.bounds;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = -(bounds.minY + bounds.maxY) / 2;
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxY - bounds.minY;

  const groundGeo = new THREE.PlaneGeometry(width * 1.4, depth * 1.4);
  const groundMat = new THREE.MeshStandardMaterial({ color: '#0a1522', roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, -0.4, cz);
  scene.add(ground);
  disposer.push(() => {
    groundGeo.dispose();
    groundMat.dispose();
  });

  // Grid for scale reference.
  const grid = new THREE.GridHelper(Math.max(width, depth), 40, '#173049', '#0e1c2c');
  grid.position.set(cx, -0.2, cz);
  scene.add(grid);

  // Pavements
  for (const p of airport.pavements) {
    const shape = new THREE.Shape(p.polygon.map((pt) => new THREE.Vector2(pt.x, -pt.y)));
    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshStandardMaterial({ color: '#101c2c', roughness: 1 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    scene.add(mesh);
    disposer.push(() => {
      geo.dispose();
      mat.dispose();
    });
  }

  // Runways
  for (const runway of airport.runways) {
    const geo = new THREE.BoxGeometry(runway.widthM, 1.2, runway.lengthM);
    const mat = new THREE.MeshStandardMaterial({ color: '#39465c', roughness: 0.9 });
    const mesh = new THREE.Mesh(geo, mat);
    const mid = v.scale(v.add(runway.start, runway.end), 0.5);
    mesh.position.set(mid.x, 0.6, -mid.y);
    mesh.rotation.y = Math.PI - (runway.headingDeg * Math.PI) / 180;
    scene.add(mesh);
    disposer.push(() => {
      geo.dispose();
      mat.dispose();
    });

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(runway.start.x, 1.4, -runway.start.y),
      new THREE.Vector3(runway.end.x, 1.4, -runway.end.y),
    ]);
    const lineMat = new THREE.LineDashedMaterial({ color: '#cfdcef', dashSize: 60, gapSize: 45 });
    const line = new THREE.Line(lineGeo, lineMat);
    line.computeLineDistances();
    scene.add(line);
    disposer.push(() => {
      lineGeo.dispose();
      lineMat.dispose();
    });
  }

  // Taxiway lines
  const nodeById = new Map(airport.taxiNodes.map((n) => [n.id, n]));
  const points: THREE.Vector3[] = [];
  for (const edge of airport.taxiEdges) {
    const a = nodeById.get(edge.from);
    const b = nodeById.get(edge.to);
    if (!a || !b) continue;
    points.push(new THREE.Vector3(a.x, 0.9, -a.y));
    points.push(new THREE.Vector3(b.x, 0.9, -b.y));
  }
  const taxiGeo = new THREE.BufferGeometry().setFromPoints(points);
  const taxiMat = new THREE.LineBasicMaterial({ color: '#2b7fa8', transparent: true, opacity: 0.85 });
  scene.add(new THREE.LineSegments(taxiGeo, taxiMat));
  disposer.push(() => {
    taxiGeo.dispose();
    taxiMat.dispose();
  });

  // Buildings
  for (const building of airport.buildings) {
    const shape = new THREE.Shape(building.polygon.map((pt) => new THREE.Vector2(pt.x, -pt.y)));
    const height =
      building.kind === 'terminal' ? 28 : building.kind === 'tower' ? 78 : building.kind === 'hangar' ? 22 : 16;
    const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    const colour =
      building.kind === 'terminal'
        ? '#1d3352'
        : building.kind === 'tower'
          ? '#31567f'
          : building.kind === 'hangar'
            ? '#233349'
            : '#1a2a3f';
    const mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.75, metalness: 0.12 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0;
    scene.add(mesh);
    disposer.push(() => {
      geo.dispose();
      mat.dispose();
    });
  }

  const aircraftGroup = new THREE.Group();
  scene.add(aircraftGroup);

  return { scene, aircraftGroup, disposer: () => disposer.forEach((fn) => fn()) };
}

export function Airport3D() {
  const airportId = useSimStore((s) => s.world.airportId);
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const airport = getAirport(airportId);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const { scene, aircraftGroup, disposer } = buildScene(airport);
    const camera = new THREE.PerspectiveCamera(50, mount.clientWidth / mount.clientHeight, 10, 60000);
    const centre = new THREE.Vector3(
      (airport.bounds.minX + airport.bounds.maxX) / 2,
      0,
      -(airport.bounds.minY + airport.bounds.maxY) / 2,
    );
    camera.position.set(centre.x + 2600, 2400, centre.z + 3200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(centre);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.minDistance = 300;
    controls.maxDistance = 18000;
    controls.update();

    const aircraftMeshes = new Map<string, THREE.Group>();
    const planeGeo = new THREE.ConeGeometry(28, 78, 4);
    planeGeo.rotateX(Math.PI / 2);
    const planeMat = new THREE.MeshStandardMaterial({ color: '#38e0f0', emissive: '#0d5a66', roughness: 0.4 });

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const state = useSimStore.getState();
      const aircraft = state.world.aircraft;
      const seen = new Set<string>();
      for (const a of aircraft) {
        seen.add(a.id);
        let group = aircraftMeshes.get(a.id);
        if (!group) {
          group = new THREE.Group();
          const cone = new THREE.Mesh(planeGeo, planeMat);
          group.add(cone);
          aircraftGroup.add(group);
          aircraftMeshes.set(a.id, group);
        }
        const groundY = 40;
        const y = a.motion === 'air' ? groundY + a.altitudeFt * 0.3048 : groundY;
        group.position.set(a.x, y, -a.y);
        group.rotation.y = Math.PI - (a.headingDeg * Math.PI) / 180;
        const scale = a.motion === 'air' ? 0.8 : 0.55;
        group.scale.setScalar(scale);
      }
      for (const [id, group] of aircraftMeshes) {
        if (!seen.has(id)) {
          aircraftGroup.remove(group);
          aircraftMeshes.delete(id);
        }
      }
      controls.update();
      clock.getDelta();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      planeGeo.dispose();
      planeMat.dispose();
      disposer();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [airportId]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-md bg-navy-950">
      <div ref={mountRef} className="h-full w-full" />
      <div className="pointer-events-none absolute left-3 top-3 rounded border border-panel-edge/80 bg-navy-950/80 px-2 py-1 text-[10px] uppercase tracking-wider text-slate-500">
        Drag to orbit · scroll to zoom
      </div>
    </div>
  );
}
