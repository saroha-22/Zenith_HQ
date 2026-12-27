import { getCharacterById } from '../utils/characters';

function HairBack({ style, color }) {
  if (style === 'ponytail') {
    return <ellipse cx="16" cy="24" rx="6" ry="10" transform="rotate(-18 16 24)" fill={color} />;
  }
  if (style === 'wavy') {
    return <ellipse cx="32" cy="23" rx="17" ry="14" fill={color} />;
  }
  if (style === 'curly') {
    return (
      <g fill={color}>
        <circle cx="19" cy="19" r="6" />
        <circle cx="45" cy="19" r="6" />
        <circle cx="24" cy="13" r="6" />
        <circle cx="40" cy="13" r="6" />
        <circle cx="32" cy="11" r="6.5" />
      </g>
    );
  }
  return null;
}

function HairFront({ style, color, outfitColor }) {
  switch (style) {
    case 'wavy':
      return (
        <path
          d="M17 22c0-10 7-15 15-15s15 5 15 15c-3-4-7-6-12-5-4 1-6-1-9 1-3 2-6 1-9 4Z"
          fill={color}
        />
      );
    case 'parted':
      return (
        <path
          d="M17 23c-1-10 6-16 15-16s16 6 15 16c-3-5-8-9-14-10-1 3-6 7-16 10Z"
          fill={color}
        />
      );
    case 'spiky':
      return (
        <path
          d="M17 23l2-10 5 3 4-9 5 7 5-8 3 9 5-2 1 10c-4-4-8-5-15-5s-11 1-15 5Z"
          fill={color}
        />
      );
    case 'ponytail':
      return (
        <>
          <path
            d="M17 23c0-10 7-15 15-15s15 5 15 15c-4-5-10-7-16-6-5 1-10 3-14 6Z"
            fill={color}
          />
          <rect x="17" y="18" width="4" height="5" rx="2" fill={outfitColor} />
        </>
      );
    case 'swept':
      return (
        <path
          d="M17 24c0-11 6-17 15-17 10 0 16 6 15 16-4-3-8-6-14-6-6 0-12 2-16 7Z"
          fill={color}
        />
      );
    case 'curly':
      return (
        <>
          <path
            d="M17 21c1-9 7-13 15-13s14 4 15 13H17Z"
            fill={color}
          />
          <rect x="17.5" y="17" width="29" height="4" rx="2" fill={outfitColor} />
        </>
      );
    default:
      return null;
  }
}

function OutfitTorso({ id, color }) {
  switch (id) {
    case 'hoodie':
      return (
        <g>
          <rect x="20" y="37" width="24" height="20" rx="6" fill={color} />
          <path d="M25 37c2 4 12 4 14 0" fill="none" stroke="rgba(15,23,42,0.45)" strokeWidth="2" />
          <line x1="29" y1="39" x2="29" y2="46" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="35" y1="39" x2="35" y2="46" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="25" y="48" width="14" height="6" rx="2.5" fill="rgba(15,23,42,0.2)" />
        </g>
      );
    case 'uniform':
      return (
        <g>
          <rect x="21" y="37" width="22" height="20" rx="5" fill={color} />
          <polygon points="27,37 32,44 37,37" fill="#f8fafc" />
          <polygon points="32,41 30,48 32,51 34,48" fill="#ef4444" />
          <line x1="21" y1="53" x2="43" y2="53" stroke="rgba(15,23,42,0.3)" strokeWidth="2" />
        </g>
      );
    case 'tshirt':
      return (
        <g>
          <rect x="21" y="37" width="22" height="19" rx="5" fill={color} />
          <path d="M27 37c2 3 8 3 10 0" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.8" />
          <rect x="21" y="46" width="22" height="4" fill="rgba(255,255,255,0.75)" />
        </g>
      );
    case 'jacket':
      return (
        <g>
          <rect x="20" y="37" width="24" height="20" rx="5" fill={color} />
          <rect x="28" y="37" width="8" height="20" fill="#f8fafc" />
          <line x1="28" y1="37" x2="28" y2="57" stroke="rgba(15,23,42,0.35)" strokeWidth="1.5" />
          <line x1="36" y1="37" x2="36" y2="57" stroke="rgba(15,23,42,0.35)" strokeWidth="1.5" />
          <circle cx="24" cy="44" r="1.5" fill="rgba(255,255,255,0.7)" />
        </g>
      );
    case 'kurta':
      return (
        <g>
          <path d="M20 39c0-2 2-3 4-3h16c2 0 4 1 4 3l1 21H19l1-21Z" fill={color} />
          <line x1="32" y1="37" x2="32" y2="49" stroke="rgba(255,255,255,0.8)" strokeWidth="2" />
          <circle cx="32" cy="41" r="1" fill="#fde68a" />
          <circle cx="32" cy="44.5" r="1" fill="#fde68a" />
          <circle cx="32" cy="48" r="1" fill="#fde68a" />
        </g>
      );
    case 'sports':
      return (
        <g>
          <rect x="21" y="37" width="22" height="19" rx="5" fill={color} />
          <line x1="21" y1="42" x2="43" y2="42" stroke="#f8fafc" strokeWidth="2.5" />
          <text
            x="32"
            y="53"
            textAnchor="middle"
            fontSize="9"
            fontWeight="800"
            fill="#f8fafc"
            fontFamily="Inter, sans-serif"
          >
            7
          </text>
        </g>
      );
    default:
      return <rect x="21" y="37" width="22" height="19" rx="5" fill={color} />;
  }
}

export default function CharacterAvatar({
  characterId,
  color = '#38bdf8',
  size = 64,
  walking = false,
  className = '',
}) {
  const ch = getCharacterById(characterId);
  const height = Math.round(size * (76 / 64));

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 64 76"
      className={`chibi-svg${walking ? ' is-walking' : ''}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={`${ch.name} character`}
    >
      {/* Ground shadow */}
      <ellipse cx="32" cy="71" rx="14" ry="3.5" fill="rgba(15, 23, 42, 0.45)" />

      <g className="chibi-body">
        {/* Left leg + shoe */}
        <g className="chibi-leg chibi-leg-l">
          <rect x="23" y="54" width="7" height="13" rx="3" fill={ch.pantsColor} />
          <ellipse cx="26.5" cy="68" rx="5" ry="3" fill={ch.shoeColor} stroke="rgba(15,23,42,0.4)" strokeWidth="1" />
        </g>

        {/* Right leg + shoe */}
        <g className="chibi-leg chibi-leg-r">
          <rect x="34" y="54" width="7" height="13" rx="3" fill={ch.pantsColor} />
          <ellipse cx="37.5" cy="68" rx="5" ry="3" fill={ch.shoeColor} stroke="rgba(15,23,42,0.4)" strokeWidth="1" />
        </g>

        {/* Left arm */}
        <g className="chibi-arm chibi-arm-l">
          <rect x="13" y="38" width="7" height="14" rx="3.5" fill={ch.id === 'tshirt' || ch.id === 'sports' ? ch.skinColor : color} />
          {ch.id === 'tshirt' || ch.id === 'sports' ? (
            <rect x="13" y="38" width="7" height="6" rx="3" fill={color} />
          ) : null}
          <circle cx="16.5" cy="52" r="3" fill={ch.skinColor} />
        </g>

        {/* Right arm */}
        <g className="chibi-arm chibi-arm-r">
          <rect x="44" y="38" width="7" height="14" rx="3.5" fill={ch.id === 'tshirt' || ch.id === 'sports' ? ch.skinColor : color} />
          {ch.id === 'tshirt' || ch.id === 'sports' ? (
            <rect x="44" y="38" width="7" height="6" rx="3" fill={color} />
          ) : null}
          <circle cx="47.5" cy="52" r="3" fill={ch.skinColor} />
        </g>

        {/* Outfit torso */}
        <OutfitTorso id={ch.id} color={color} />

        {/* Hair behind head */}
        <HairBack style={ch.hairStyle} color={ch.hairColor} />

        {/* Round head */}
        <circle cx="32" cy="23" r="14.5" fill={ch.skinColor} stroke="rgba(15,23,42,0.18)" strokeWidth="1" />

        {/* Eyes & cheeks */}
        <circle cx="27" cy="25" r="2.2" fill="#0f172a" />
        <circle cx="37" cy="25" r="2.2" fill="#0f172a" />
        <circle cx="27.8" cy="24.2" r="0.8" fill="#ffffff" />
        <circle cx="37.8" cy="24.2" r="0.8" fill="#ffffff" />
        <ellipse cx="23.5" cy="28" rx="2.4" ry="1.3" fill="rgba(244, 114, 182, 0.35)" />
        <ellipse cx="40.5" cy="28" rx="2.4" ry="1.3" fill="rgba(244, 114, 182, 0.35)" />
        <path d="M29.5 29.5c1.5 1.5 3.5 1.5 5 0" fill="none" stroke="#78350f" strokeWidth="1.4" strokeLinecap="round" />

        {/* Front hairstyle */}
        <HairFront style={ch.hairStyle} color={ch.hairColor} outfitColor={color} />
      </g>
    </svg>
  );
}
