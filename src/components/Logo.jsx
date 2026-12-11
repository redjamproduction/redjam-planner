export const MONOGRAM = 'https://assets.cdn.filesafe.space/uNcwMEqkFe4uYIFbTBkj/media/6ad693869cfc3bf8b3886b27.png';

export function Logo({ small }) {
  return (
    <a className={`logo ${small ? 'small' : ''}`} href="#/">
      <img src={MONOGRAM} alt="" width={small ? 28 : 44} height={small ? 28 : 44} />
      <span>REZIA &amp; JAMAL</span>
    </a>
  );
}
