import { isWoman } from './gender';

describe('isWoman', () => {
  it('goes by the surname’s last letter', () => {
    expect(isWoman('Лорита Георгиева Радева')).toBeTrue();
    expect(isWoman('Иван Михайлов Алексиев')).toBeFalse();
    expect(isWoman('Росица Юри Николова')).toBeTrue();
  });

  it('knows the names the rule gets wrong', () => {
    expect(isWoman('Карлос Арналдо Контрера')).toBeFalse();
    expect(isWoman('Малина Едрева Одоен')).toBeTrue();
    expect(isWoman('Цветелина Калинова Симеонова-Заркин')).toBeTrue();
  });
});
