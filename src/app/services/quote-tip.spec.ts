import { quoteTipHtml } from './quote-tip';

describe('quoteTipHtml', () => {
  it('drops the outer quotation marks and sets apart what the editor added', () => {
    const html = quoteTipHtml('„Правомощие на [Надзорния съвет] е да избира […] членовете.“', 'Одит, с. 14');
    expect(html).toContain(
      '<p class="quote-tip-passage">Правомощие на <span class="quote-tip-added">Надзорния съвет</span> е да избира <span class="quote-tip-gap">…</span> членовете.</p>'
    );
    expect(html).toContain('<p class="quote-tip-source">Одит, с. 14</p>');
  });

  it('escapes the passage and the source', () => {
    const html = quoteTipHtml('a <b> & c', '"x"');
    expect(html).toContain('a &lt;b&gt; &amp; c');
    expect(html).toContain('&quot;x&quot;');
  });
});
