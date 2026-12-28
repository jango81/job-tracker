import { HiddenElementDetector } from './hidden-element.detector.js';

describe('HiddenElementDetector.isHidden', () => {
  const detector = new HiddenElementDetector();

  it.each<Record<string, string>>([
    { hidden: '' },
    { hidden: 'until-found' },
    { 'aria-hidden': 'true' },
    { 'aria-hidden': ' TRUE ' },
  ])('hides an element with the attributes %o', (attributes) => {
    expect(detector.isHidden('div', attributes)).toBe(true);
  });

  it.each([
    'display:none',
    'color: red; DISPLAY : None ;',
    'display:none!important',
    'display: none ! important',
    'dis/* x */play: no/**/ne',
    '/* a */display:none/* b',
    'visibility:hidden',
    'visibility: collapse',
    'opacity:0',
    'opacity: 0.0',
    'opacity: .0 !important',
    'opacity: 0%',
    'font-size:0',
    'font-size: 0px',
    'font-size: 0.0em',
    'display:n\\6fne',
    'display:n\\6F ne',
    'display:\\00006eone',
    'd\\69splay:none',
    'vi\\sibility:hidden',
  ])('hides an element with the style "%s"', (style) => {
    expect(detector.isHidden('div', { style })).toBe(true);
  });

  it.each([
    '',
    ';;:',
    'display:block',
    'display',
    'none',
    '/* display:none */ color: red',
    'visibility:visible',
    'opacity:0.5',
    'opacity:',
    'font-size:10px',
    'font-size:0.8em',
    '--display:none',
    'background:url(display:none)',
    'display\\:none',
    'color:red\\3b display:none',
    'display:\\110000 none',
    'display:none\\',
  ])('shows an element with the style "%s"', (style) => {
    expect(detector.isHidden('div', { style })).toBe(false);
  });

  it('shows an element with aria-hidden="false"', () => {
    expect(detector.isHidden('div', { 'aria-hidden': 'false' })).toBe(false);
  });

  it.each(['html', 'body'])('never hides <%s>', (name) => {
    expect(detector.isHidden(name, { hidden: '', style: 'display:none' })).toBe(
      false,
    );
  });

  it('drops a template and not a paragraph', () => {
    expect(detector.isDropped('template')).toBe(true);
    expect(detector.isDropped('p')).toBe(false);
  });

  it('hides a closed dialog', () => {
    expect(detector.isHidden('dialog', {})).toBe(true);
  });

  it('shows an open dialog', () => {
    expect(detector.isHidden('dialog', { open: '' })).toBe(false);
  });
});
