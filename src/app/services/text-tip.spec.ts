import { textTipHtml } from './text-tip';

describe('textTipHtml', () => {
  it('sets the title over a paragraph a thought', () => {
    expect(textTipHtml('Доклади', ['Първо.', 'Второ.'])).toBe(
      '<div class="text-tip"><p class="text-tip-title">Доклади</p><p class="text-tip-text">Първо.</p><p class="text-tip-text">Второ.</p></div>'
    );
  });

  it('escapes what it is given', () => {
    expect(textTipHtml('А & Б', ['<b>'])).toBe('<div class="text-tip"><p class="text-tip-title">А &amp; Б</p><p class="text-tip-text">&lt;b&gt;</p></div>');
  });
});
