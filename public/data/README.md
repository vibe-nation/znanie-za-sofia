# Данни / Data

## Български

Данните, от които се строи сайтът „Знание за София“. Сайтът ги чете при всяко отваряне, а билдът – когато пише готовите страници, затова след промяна в тях сайтът се билдва наново. Всяко твърдение в тях има източник, обикновено с цитат от него.

- `roles.json` – длъжностите и мандатите по тях: кметовете на София, ръководството и собствениците на „Топлофикация София“, най-голямата група в Столичния общински съвет. Редовете на графиката на началната страница.
- `persons.json` – портретите на хората от `roles.json` и `events.json`, по точното им име.
- `events.json` – събитията по времевата линия и кои от хората засягат.
- `periods.json` – периоди, оцветени като ленти зад графиката.
- `highlights.json` – твърденията в „Ретроспекция на управлението“ и какво осветява всяко от тях в графиката.
- `charts.json` – линиите под графиката: показатели от годишните отчети на „Топлофикация София“, всяка точка с източник, страница и цитат.
- `metrics/` – по едно обяснение за всяка линия от `charts.json`: какво мери и по-добре ли е да расте, или да пада.
- `toplofikacia-sofia/` – PDF файловете зад линиите: годишните финансови отчети и докладите на дружеството, одитът на Сметната палата и решение № 340 на Столичния общински съвет от 2024 г.
- `supervisory-board-vote.json` – поименното гласуване на съвета, с което през 2024 г. е избран надзорният съвет на „Топлофикация София“.
- `councillors.json` – всички общински съветници в Столичния общински съвет от 1995 г. насам: мандат, листа и група.
- `council-early-terms.json` – местата на групите в съвета преди 2007 г., за които няма пълни списъци със съветници.
- `councillor-photos.json` – портретите на общинските съветници, по трите им имена, с източника на всяка снимка.
- `committees.json` – председателите, зам.-председателите и членовете на постоянните комисии на съвета от 2011 г. насам, какво прави всяка комисия, решенията, с които са избрани, и как е гласувано по тях.
- `committee-work.json` – таблицата „Тежестта на комисиите“: по колко доклада всяка комисия е водила и по колко е дала становище в мандат 2023–2027, парите в ресора ѝ, какво правят комисиите и техните председатели.
- `council-questions.json` – въпросите на „Познаваш ли СОС“ на страницата на съвета: всеки с отговора си, източниците му и какво осветява в графиките на съветниците и на комисиите. Пише се на ръка; тест проверява препратките на всеки отговор срещу `councillors.json` и `committees.json`.
- `companies.json` – дружествата и лечебните заведения (болници и диагностично-консултативни центрове), изцяло собственост на Столичната община, и кой ги е управлявал от 2007 г. насам, по Търговския регистър и решенията на съвета; за лечебните заведения – и чия собственост са били преди 2009 г.
- `company-photos.json` – портретите на хората от ръководствата на дружествата, с източник, който казва кой е на снимката.
- `company-parties.json` – партийните връзки на хора от ръководствата на дружествата, които са били общински съветници в София.
- `page-texts.json` – кратките текстове под заглавията на страниците: чии са общинските дружества.

## English

The data the site „Знание за София“ (Knowledge about Sofia) is built from. The site reads it on every visit and the build reads it when it writes the prerendered pages, so after a change the site is built again. Every claim in it has a source, mostly with a quote from it.

- `roles.json` – offices and their tenures: the mayors of Sofia, the management and owners of „Топлофикация София“ (Sofia's district heating company), the largest group in the Sofia Municipal Council. The rows of the chart on the front page.
- `persons.json` – portraits of the people in `roles.json` and `events.json`, by their exact name.
- `events.json` – the events on the timeline and which of those people they concern.
- `periods.json` – stretches of time drawn as coloured bands behind the chart.
- `highlights.json` – the statements of „Ретроспекция на управлението“ (a look back at the management) and what each lights up in the chart.
- `charts.json` – the lines under the chart: figures from the annual reports of „Топлофикация София“, each point with its source, page and quote.
- `metrics/` – one explanation for each line of `charts.json`: what it measures and whether it is better when it rises or falls.
- `toplofikacia-sofia/` – the PDF files behind the lines: the company's annual financial statements and reports, the audit of the National Audit Office (Сметна палата) and Decision No. 340 of the Sofia Municipal Council of 2024.
- `supervisory-board-vote.json` – the council's roll call that elected the supervisory board of „Топлофикация София“ in 2024.
- `councillors.json` – every member of the Sofia Municipal Council since 1995: term, list and group.
- `council-early-terms.json` – the groups' seats in the council before 2007, for which there are no full lists of councillors.
- `councillor-photos.json` – the councillors' portraits, by their three names, with the source of each picture.
- `committees.json` – the chairs, vice-chairs and members of the council's standing committees since 2011, what each committee does, the decisions that elected them and how those were voted.
- `committee-work.json` – the table „Тежестта на комисиите“ (the weight of the committees): how many reports each committee led and gave an opinion on in the 2023–2027 term, the money of its field, and what the committees and their chairs do.
- `council-questions.json` – the questions of „Познаваш ли СОС“ (do you know the council) on the council's page: each with its answer, its sources and what it lights in the charts of the councillors and of the committees. Written by hand; a test checks every answer's targets against `councillors.json` and `committees.json`.
- `companies.json` – the companies and healthcare establishments (hospitals and outpatient centres) wholly owned by Sofia Municipality and who has run them since 2007, from the Trade Register and the council's decisions; for the healthcare ones, also whose they were before 2009.
- `company-photos.json` – portraits of the people who run the companies, each with a source that says who is in the picture.
- `company-parties.json` – party ties of people who ran the companies and were municipal councillors in Sofia.
- `page-texts.json` – the short texts under the pages' headings: whose the municipal companies are.
