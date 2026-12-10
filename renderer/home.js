// 집 모드: 평소엔 캐릭터가 집에 쏙 들어가 있다가, 부르면(단축키·알림·집 누르기) 문 열고 나온다.
// - 컴퓨터: 집에 들어가면 창을 아예 숨긴다 (keepHouse=false)
// - 폰: 작은 집만 남겨 두고, 누르면 나온다 (keepHouse=true)
//
// 상태: 'out' (나와 있음) → 'going' (들어가는 중) → 'in' (집 안) → 'coming' (나오는 중) → 'out'

const NS = 'http://www.w3.org/2000/svg';

function houseSvg() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.innerHTML = `
    <ellipse cx="50" cy="94" rx="36" ry="4" fill="rgba(60,40,90,0.16)"/>
    <rect x="66" y="16" width="9" height="20" rx="2" fill="#d77a8c"/>
    <rect x="20" y="44" width="60" height="48" rx="7" fill="#fff6ea" stroke="#ecd9c3" stroke-width="2"/>
    <path d="M8 50 L50 13 L92 50" fill="#ff9db0" stroke="#ff8aa1" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="31" cy="62" r="6" fill="#bfe3ff" stroke="#ecd9c3" stroke-width="2"/>
    <circle cx="69" cy="62" r="6" fill="#bfe3ff" stroke="#ecd9c3" stroke-width="2"/>
    <path d="M39 92 V72 a11 11 0 0 1 22 0 V92 Z" fill="#4a3048"/>
    <path class="door" d="M39 92 V72 a11 11 0 0 1 22 0 V92 Z" fill="#c98b5a" stroke="#b07444" stroke-width="1.5"/>
    <circle class="knob" cx="56" cy="82" r="1.8" fill="#ffe08a"/>`;
  return svg;
}

export function createHome({ stage, char3d, keepHouse = false, onState = () => {}, onChange = () => {} }) {
  const house = document.createElement('div');
  house.id = 'house';
  house.append(houseSvg());
  stage.prepend(house); // 캐릭터 뒤에 그린다

  let state = 'out';
  let timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const set = (s) => {
    state = s;
    stage.dataset.home = s;
    onState(s);
    onChange();
  };
  stage.dataset.home = 'out';

  // 들어가기: 집이 뿅 → 문 열림 → 캐릭터가 문으로 쏙 → 문 닫힘 → (컴퓨터) 집도 사라짐 / (폰) 작은 집만 남음
  function goIn({ instant = false } = {}) {
    if (state === 'in' || state === 'going') return;
    clear();
    stage.classList.remove('home-coming');
    if (instant) {
      stage.classList.add('home-hide');
      house.classList.remove('open');
      house.classList.toggle('show', keepHouse);
      house.classList.toggle('mini', keepHouse);
      char3d.setPaused(true);
      set('in');
      return;
    }
    set('going');
    stage.classList.add('home-anim', 'home-going');
    house.classList.remove('mini');
    house.classList.add('show');
    later(260, () => house.classList.add('open'));
    later(420, () => char3d.hop(0.28));
    later(560, () => stage.classList.add('home-hide'));
    later(1080, () => {
      house.classList.remove('open');
      house.classList.add('squish');
    });
    later(1420, () => {
      house.classList.remove('squish');
      if (keepHouse) house.classList.add('mini');
      else house.classList.remove('show');
    });
    later(1760, () => {
      stage.classList.remove('home-anim', 'home-going');
      char3d.setPaused(true);
      set('in');
    });
  }

  // 나오기: 집이 뿅 → 문 열림 → 캐릭터가 문에서 쑥 → 문 닫힘 → 집이 쏙 사라짐
  function comeOut() {
    if (state === 'out' || state === 'coming') return;
    clear();
    char3d.setPaused(false);
    set('coming');
    stage.classList.remove('home-going');
    stage.classList.add('home-anim', 'home-coming', 'home-hide');
    house.classList.remove('mini', 'squish');
    house.classList.add('show');
    later(220, () => house.classList.add('open'));
    later(380, () => {
      stage.classList.remove('home-hide');
      char3d.hop(0.35);
      char3d.express('happy', 1.4);
    });
    later(980, () => house.classList.remove('open'));
    later(1180, () => house.classList.remove('show'));
    later(1560, () => {
      stage.classList.remove('home-anim', 'home-coming');
      set('out');
    });
  }

  return {
    goIn,
    comeOut,
    toggle: () => (state === 'out' || state === 'coming' ? goIn() : comeOut()),
    state: () => state,
    isOut: () => state === 'out',
    // 캐릭터가 화면에 (조금이라도) 보이는지
    showsChar: () => state !== 'in',
    // 집이 차지하는 자리 (창 모양 자르기용, 화면 기준)
    // (커지는 애니메이션 중이어도 다 커졌을 때 크기로 잡는다)
    houseRect: () => {
      if (!house.classList.contains('show')) return null;
      const s = stage.getBoundingClientRect();
      const w = house.offsetWidth;
      const h = house.offsetHeight;
      const mini = house.classList.contains('mini');
      const k = mini ? 0.7 : 1;
      const bob = mini ? h * k * 0.06 : 0; // 살랑살랑 올라가는 만큼
      const cx = mini ? s.left + stage.offsetWidth / 2 : s.left + house.offsetLeft + w / 2; // 작은 집은 가운데
      return { x: cx - (w * k) / 2, y: s.top + house.offsetTop + h - h * k - bob, width: w * k, height: h * k + bob };
    },
    houseEl: house,
    keepHouse,
  };
}
