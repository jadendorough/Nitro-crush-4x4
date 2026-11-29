(function initTruckCustomizer() {
  const SAVE_KEY = 'nc4x4_custom_v1';
  const PAINTS = [
    { name: 'CRIMSON', hex: '#ef4444', cost: 0 },
    { name: 'COBALT',  hex: '#3b82f6', cost: 500 },
    { name: 'TOXIC',   hex: '#22c55e', cost: 500 },
    { name: 'GOLD',    hex: '#eab308', cost: 1000 },
    { name: 'STEALTH', hex: '#1e293b', cost: 1000 },
    { name: 'NEON',    hex: '#a855f7', cost: 1500 },
    { name: 'HOTPINK', hex: '#ec4899', cost: 1500 },
    { name: 'ARCTIC',  hex: '#f8fafc', cost: 2000 }
  ];
  const KITS = [
    { id: 'stock',      name: 'STOCK BODY',       cost: 0 },
    { id: 'bull_horns', name: 'BULL HORNS',       cost: 2500 },
    { id: 'nitro_cage', name: 'NITRO CAGE + LED', cost: 4000 }
  ];

  let state = {
    paint: '#ef4444',
    kit: 'stock',
    ownedPaints: ['#ef4444'],
    ownedKits: ['stock']
  };

  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (saved && saved.paint) {
      if (saved.kit === 'horns') saved.kit = 'bull_horns';
      if (saved.kit === 'cage') saved.kit = 'nitro_cage';
      if (Array.isArray(saved.ownedKits)) {
        saved.ownedKits = saved.ownedKits.map(k =>
          k === 'horns' ? 'bull_horns' : k === 'cage' ? 'nitro_cage' : k
        );
      }
      state = saved;
    }
  } catch (_) {}

  function syncTruckKeys() {
    try {
      localStorage.setItem('nc4x4_paint', state.paint);
      localStorage.setItem('nc4x4_bodyLook', state.kit);
    } catch (_) {}
  }

  function saveCustom() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (_) {}
    syncTruckKeys();
  }

  syncTruckKeys();

  function getCash() {
    if (typeof playerCash !== 'undefined') return playerCash;
    if (typeof save !== 'undefined' && typeof save.cash === 'number') return save.cash;
    return 5000;
  }

  function spendCash(amount) {
    if (typeof playerCash !== 'undefined') {
      playerCash -= amount;
      return true;
    }
    if (typeof save !== 'undefined' && typeof save.cash === 'number') {
      save.cash -= amount;
      if (typeof saveGame === 'function') saveGame();
      return true;
    }
    return true;
  }

  window.applyTruckVisuals = function (truckObj) {
    const playerTruck = typeof race !== 'undefined' && race && race.player;
    const target = truckObj || (playerTruck && (playerTruck.mesh || playerTruck));
    if (!target) return;

    const targets = [playerTruck, target].filter(Boolean);
    targets.forEach(t => {
      t.color = state.paint;
      t.paint = state.paint;
      t.bodyColor = state.paint;
      t.bodyLook = state.kit;
      if (t.cfg) t.cfg.color = state.paint;
      if (typeof t.updateVisuals === 'function') t.updateVisuals();
      if (typeof t.buildMesh === 'function') t.buildMesh();
    });

    if (typeof target.traverse === 'function') {
      target.traverse(child => {
        if (!child.isMesh || !child.material) return;
        const name = (child.name || '').toLowerCase();
        if (name.includes('tire') || name.includes('wheel') || name.includes('glass') || child.userData.noPaint) {
          return;
        }

        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(mat => {
          if (mat.color) {
            mat.color.set(state.paint);
            mat.needsUpdate = true;
          }
        });
      });

      const oldKit = target.getObjectByName('custom_body_kit');
      if (oldKit) target.remove(oldKit);

      if (typeof THREE !== 'undefined' && state.kit !== 'stock') {
        const kitGroup = new THREE.Group();
        kitGroup.name = 'custom_body_kit';
        if (state.kit === 'bull_horns') {
          const hornMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.4, roughness: 0.3 });
          const geo = new THREE.ConeGeometry(0.14, 0.85, 8);
          const leftH = new THREE.Mesh(geo, hornMat);
          leftH.position.set(-0.55, 1.35, 1.45);
          leftH.rotation.set(0.4, 0, 0.65);
          const rightH = leftH.clone();
          rightH.position.x = 0.55;
          rightH.rotation.z = -0.65;
          kitGroup.add(leftH, rightH);
        } else if (state.kit === 'nitro_cage') {
          const barMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.6 });
          const bar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.16, 0.18), barMat);
          bar.position.set(0, 1.68, 0.45);
          kitGroup.add(bar);
        }
        target.add(kitGroup);
      }
    }
  };
  function renderCustomModal() {
    let modal = document.getElementById('custom-shop-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'custom-shop-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:1200;background:rgba(2,6,23,0.86);display:none;align-items:center;justify-content:center;padding:16px';
      document.body.appendChild(modal);
    }

    const cash = getCash();
    let paintHtml = '';
    for (let i = 0; i < PAINTS.length; i++) {
      const p = PAINTS[i];
      const owned = state.ownedPaints.indexOf(p.hex) !== -1;
      const active = state.paint === p.hex;
      const border = active ? '3px solid #fff' : '1px solid #475569';
      const label = active ? 'EQUIPPED' : (owned ? 'SELECT' : '$' + p.cost);
      paintHtml += `<button type="button" data-paint="${i}" style="padding:8px;border-radius:10px;border:${border};background:${p.hex};color:#fff;text-shadow:0 1px 3px #000;font-weight:900;font-size:11px">${p.name}<br>${label}</button>`;
    }

    let kitHtml = '';
    for (let i = 0; i < KITS.length; i++) {
      const k = KITS[i];
      const owned = state.ownedKits.indexOf(k.id) !== -1;
      const active = state.kit === k.id;
      const bg = active ? '#16a34a' : (owned ? '#1e293b' : '#b45309');
      const label = active ? 'EQUIPPED' : (owned ? 'EQUIP' : 'BUY $' + k.cost);
      kitHtml += `<button type="button" data-kit="${i}" style="width:100%;padding:10px;margin-bottom:6px;border-radius:10px;border:1px solid #f59e0b;background:${bg};color:#fff;font-weight:900;display:flex;justify-content:space-between"><span>${k.name}</span><span>${label}</span></button>`;
    }

    modal.innerHTML = `
      <div style="width:100%;max-width:360px;background:#0f172a;border:2px solid #f59e0b;border-radius:16px;padding:16px;color:#fff;font-family:sans-serif">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <strong style="font-size:18px;color:#fbbf24">🎨 PAINT & BODY SHOP</strong>
          <span style="background:#1e293b;padding:4px 10px;border-radius:8px;color:#4ade80;font-weight:900">$${cash}</span>
        </div>
        <div style="font-size:12px;color:#94a3b8;margin-bottom:6px;font-weight:800">TRUCK PAINT</div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:14px">${paintHtml}</div>
        <div style="font-size:12px;color:#94a3b8;margin-bottom:6px;font-weight:800">ALTERNATE BODY LOOKS</div>
        <div>${kitHtml}</div>
        <button type="button" id="close-custom-shop" style="width:100%;padding:11px;margin-top:8px;border-radius:10px;border:none;background:#ef4444;color:#fff;font-weight:900">DONE</button>
      </div>`;

    modal.querySelectorAll('[data-paint]').forEach(btn => {
      btn.onclick = () => {
        const p = PAINTS[Number(btn.getAttribute('data-paint'))];
        if (state.ownedPaints.indexOf(p.hex) === -1) {
          if (getCash() < p.cost) {
            if (typeof showPopup === 'function') showPopup('NOT ENOUGH CASH!', 1400);
            return;
          }
          spendCash(p.cost);
          state.ownedPaints.push(p.hex);
        }
        state.paint = p.hex;
        saveCustom();
        window.applyTruckVisuals();
        renderCustomModal();
      };
    });

    modal.querySelectorAll('[data-kit]').forEach(btn => {
      btn.onclick = () => {
        const k = KITS[Number(btn.getAttribute('data-kit'))];
        if (state.ownedKits.indexOf(k.id) === -1) {
          if (getCash() < k.cost) {
            if (typeof showPopup === 'function') showPopup('NOT ENOUGH CASH!', 1400);
            return;
          }
          spendCash(k.cost);
          state.ownedKits.push(k.id);
        }
        state.kit = k.id;
        saveCustom();
        window.applyTruckVisuals();
        renderCustomModal();
      };
    });

    document.getElementById('close-custom-shop').onclick = () => {
      modal.style.display = 'none';
    };
  }

  window.openTruckCustomizer = () => {
    renderCustomModal();
    document.getElementById('custom-shop-modal').style.display = 'flex';
  };

  const shopBtn = document.createElement('button');
  shopBtn.type = 'button';
  shopBtn.id = 'btn-paint-shop';
  shopBtn.textContent = '🎨 CUSTOMIZE';
  shopBtn.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:950;padding:10px 14px;border-radius:12px;border:2px solid #f59e0b;background:#0f172a;color:#fbbf24;font-weight:900;font-size:13px';
  shopBtn.onclick = window.openTruckCustomizer;
  document.body.appendChild(shopBtn);

  setInterval(() => {
    const inRace = typeof race !== 'undefined' && race && race.player;
    shopBtn.style.display = inRace ? 'none' : 'block';
    if (inRace && !race.player._customApplied) {
      window.applyTruckVisuals(race.player.mesh || race.player);
      race.player._customApplied = true;
    }
  }, 400);
})();
