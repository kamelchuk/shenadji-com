// Тексти головної сторінки українською та англійською.
// Основа: макет /mnt/project-files/shena-sajt/maket і тексти старого сайту (архів 08.12.2026).
// Позначки «[ ціна ]», «[ N ]», «[ дата ]» — плейсхолдери, поки немає даних від Шени.

// Відгук. Підпис може бути анонімним за згодою клієнта: name — ім'я, ініціали
// («О. К.») або псевдонім; alias: true додає позначку «ім'я змінено».
// role, format (послуга, напр. «розбір Бацзи») і date необов'язкові.
// shot — скріншот відгуку (напр. з Instagram), файл у public/reviews/, напр. 'reviews/olena.webp'.
// На скріншоті ДО публікації закрити (розмити) обличчя на аватарці й фото, за потреби нік.
// З shot поле text можна не заповнювати, тоді воно стає підписом-описом картинки для пошуку.
// Лише справжні відгуки з дозволу клієнта на публікацію.
export type Review = { name: string; text?: string; shot?: string; role?: string; format?: string; date?: string; alias?: boolean };

export const home = {
  uk: {
    announce: {
      label: 'Набір відкрито',
      text: 'Ретрит, 3,5 дні · залишилось [ N ] місць',
    },
    hero: {
      trust: '25+ років практики · онлайн і офлайн',
      titleA: 'Поверніться до тиші, ясності',
      titleB: 'й опори в собі',
      lead:
        'Майстер Шена, духовна наставниця. Медитація, дихання, тілесна робота й робота з підсвідомими сценаріями, щоб пройти шлях від виснаження й тривоги до цілісності та живого контакту з собою.',
      secondary: 'Безкоштовна практика',
      tagName: 'Шена Джи',
      tagRole: 'Духовна наставниця',
      tagBadge: 'Онлайн і офлайн',
      photoAlt: 'Шена Джи на березі моря на заході сонця, руки складені над головою',
    },
    stats: [
      { n: '25+', label: 'років особистої практики' },
      { n: '15+', label: 'років роботи з людьми' },
      { n: '15+', label: 'країн, звідки клієнти' },
      { n: '500+', label: 'учнів програм' },
      { n: '5000+', label: 'клієнтів загалом' },
    ],
    requests: {
      eyebrow: 'З чим приходять',
      title: 'Що вас турбує зараз?',
      fits: "Що підійде",
      cta: "Написати Шені",
      courseLabel: "Курс",
      courseTitle: "Шлях 24 рун",
      courseText: "Навчальна програма Шени: руни як мова змін і внутрішнього вибору",
      close: "Згорнути",
      items: [
        { id: "burnout", name: "Вигорання і втома", title: "Коли сил немає навіть на відпочинок", text: "Вигорання рідко лікується відпусткою: тіло відпочиває, а напруга всередині лишається. Шена починає зі стану: дихання, тілесна практика й тиша повертають ресурс, а потім разом шукаємо, що саме вас виснажує і що можна змінити.", quote: "Спершу відновлюємо опору, потім рішення.", formats: ["Індивідуальна сесія", "Безкоштовна медитація «Повернення до тиші»", "Ретрит для глибокого відновлення"] },
        { id: "anxiety", name: "Тривога", title: "Коли думки біжать швидше за вас", text: "Тривогу не треба перемагати силою. Шена вчить помічати її в тілі, заземлюватися диханням і повертатися в момент. Поступово з’являється простір між подією і реакцією, а з ним спокій і ясність.", quote: "Практики, які можна робити самостійно щодня.", formats: ["Індивідуальна сесія", "Менторство з регулярною практикою", "Безкоштовна медитація"] },
        { id: "meaning", name: "Втрата сенсів", title: "Коли все є, а радості немає", text: "Втрата сенсу часто означає, що старі відповіді перестали працювати. Це не поломка, а запрошення переглянути шлях. Разом із Шеною ви шукаєте, що для вас справді живе, а карта Бацзи допомагає побачити ваші природні сильні сторони й цикли.", quote: "Не нові цілі, а чесний контакт із собою.", formats: ["Індивідуальна сесія", "Розбір карти Бацзи", "Нейрокомпас для самостійної роботи"], course: true },
        { id: "shadow", name: "Провина і тінь", title: "Те, що ми ховаємо від себе", text: "Провина, сором, «неприйнятні» почуття забирають багато сил, поки їх не бачимо. Шена бережно працює з підсвідомими сценаріями: без звинувачень і без поспіху, у безпечному просторі, де можна подивитися на тінь і повернути собі цілісність.", quote: "Конфіденційно, з повагою до ваших меж.", formats: ["Індивідуальна сесія", "Менторство від 3 місяців"] },
        { id: "worth", name: "Самознецінення", title: "Коли внутрішній критик гучніший за вас", text: "Звичка применшувати себе зазвичай має давнє коріння. На сесіях ви вчитеся чути власний голос окремо від голосів, засвоєних колись, і спиратися на те, що вже є у вас. Повага до себе росте з практики, а не з афірмацій.", quote: "Опора всередині, а не в чужому схваленні.", formats: ["Індивідуальна сесія", "Групи", "Нейрокомпас"] },
        { id: "conflict", name: "Внутрішні конфлікти", title: "Коли одна частина хоче, а інша гальмує", text: "«Хочу, але не можу», «треба, але не хочу»: так звучать частини нас із різними потребами. Шена допомагає почути кожну з них і знайти рішення, яке не ламає вас зсередини. Метафоричні карти «Нейрокомпас» добре показують такі конфлікти наочно.", quote: "Домовитися з собою, а не перемогти себе.", formats: ["Індивідуальна сесія", "Нейрокомпас", "Групи"], course: true },
        { id: "transition", name: "Перехідний період", title: "Коли старе закінчилося, а нове ще не почалося", text: "Переїзд, розлучення, втрата, зміна роботи чи віку: у перехідний період земля хитається. Шена допомагає прожити його усвідомлено, знайти опору в моменті й побачити, куди веде ваш шлях. Розбір карти Бацзи покаже, які періоди сприятливі для рішень.", quote: "Пройти зміну, не втративши себе.", formats: ["Індивідуальна сесія", "Розбір карти Бацзи", "Ретрит"], course: true },
        { id: "founder", name: "Стан власника бізнесу", title: "Ваш стан стає рішеннями компанії", text: "Власник несе відповідальність за людей, гроші й напрямок, і внутрішня напруга непомітно переходить у рішення. Шена працює зі станом як базою: тиша, ясність і баланс дають спокійніше бачити ситуацію і діяти з опори, а не зі страху.", quote: "Спершу стан, потім ясність, потім рішення.", formats: ["Менторство від 3 місяців", "Індивідуальна сесія", "Розбір карти Бацзи для рішень"] },
      ],
    },
    programs: {
      eyebrow: 'Програми',
      title: 'Оберіть свій формат',
      text: 'Від однієї зустрічі до глибокого занурення. Не знаєте, з чого почати? Опишіть запит, і ми підкажемо формат.',
      pick: 'Підібрати формат',
      items: [
        { id: 'individual', icon: 'person', badge: 'Найчастіше обирають', meta: ['1:1', '60–90 хв', 'онлайн / офлайн'], title: 'Індивідуальна робота', text: 'Глибока персональна робота зі станом, запитом і внутрішніми змінами.', price: '[ ціна ] грн', action: 'Записатися' },
        { id: 'bazi', icon: 'bazi', badge: 'Окремий формат', meta: ['1:1', 'розбір + PDF', 'онлайн'], title: 'Розбір карти Бацзи', text: 'Чотири стовпи за датою й часом народження: сильні сторони, цикли, вдалі періоди для рішень.', price: '[ ціна ] грн', action: 'Записатися' },
        { id: 'mentoring', icon: 'house', meta: ['супровід', 'від 3 місяців', 'онлайн'], title: 'Менторство', text: 'Практика, підтримка кола й поступова інтеграція змін у життя.', price: '[ ціна ] грн / міс', action: 'Деталі' },
        { id: 'groups', icon: 'group', meta: ['група', '[ N ] тижнів', 'Telegram + ефіри'], title: 'Групи', text: 'Системний супровід, ясність рішень і глибоке налаштування вектора.', price: '[ ціна ] грн', action: 'Деталі' },
        { id: 'retreat', icon: 'mountain', meta: ['3,5 дні', 'до 15+ людей', 'Україна / закордон'], title: 'Ретрит', text: 'Інтенсивне занурення, відновлення ресурсу й трансформація через практику.', price: 'від $750', action: 'Деталі' },
        { id: 'tea', icon: 'tea', meta: ['1–8 людей', '2 години', 'офлайн'], title: 'Чайна церемонія', text: 'Повільна практика уважності з чаєм. Для пар, друзів і команд.', price: '[ ціна ] грн', action: 'Замовити' },
      ],
    },
    learning: {
      eyebrow: 'Навчальні програми',
      title: 'Вчитися в Майстра',
      text: 'Авторські програми Шени з власним темпом. Скоро тут з’явиться особистий кабінет для навчання.',
      runes: { badge: 'Скоро', title: '24 руни', text: 'Навчальна програма про 24 руни: значення, практика, робота з символом. Зараз у розробці.', action: 'Дізнатися першим' },
      neuro: { badge: 'МАК-інструмент', title: 'Нейрокомпас', text: 'Авторська колода метафоричних карт для самостійної практики й роботи з фахівцем.', action: 'Детальніше' },
    },
    free: {
      eyebrow: 'Безкоштовно',
      title: 'Медитації повернення до тиші',
      text: 'Три практики від Шени, щоб відчути її метод на собі. Залиште ім’я та email, і одразу відкриється сторінка з практиками.',
      items: ['Медитація Дух', 'Медитація Сили', 'Практика Компас'],
      action: 'Отримати практику',
      photoAlt: 'Шена Джи медитує на терасі',
    },
    about: {
      eyebrow: 'Про Шену',
      title: 'Шена Джи',
      subtitle: 'Духовна наставниця, майстриня стану й провідниця глибинних трансформацій',
      paragraphs: [
        'Шена працює на перетині медитації, дихальних практик, тілесної роботи та інструментів роботи з підсвідомими сценаріями.',
        'Її підхід поєднує духовну традицію, психологічну зрілість і практичну інтеграцію змін у повсякденне життя.',
        'У центрі її роботи не «швидкі відповіді», а повернення людини до внутрішньої тиші, ясності та опори.',
      ],
      also: 'Також Шена авторка книг, чайна майстриня й поетеса.',
      photoAlt: 'Чорно-білий портрет Шени Джи',
    },
    why: {
      eyebrow: 'Чому Шена Джи',
      title: 'Простір чесної й дієвої трансформації',
      items: [
        { title: 'Глибина досвіду', text: '25+ років особистої практики і 15+ років роботи з людьми. Тільки живий досвід, який працює в реальному житті.', points: ['25+ років практики', '15+ років роботи з людьми', 'інструменти, інтегровані в життя'] },
        { title: 'Стан як база', text: 'Ми не збираємо знання «в голову», ми змінюємо стан. Тиша, ясність, опора і баланс стають точкою, з якої народжуються рішення й дії.', points: ['стан, потім ясність, потім рішення', 'практика як внутрішня дія', 'інтеграція без культу й ілюзій'] },
        { title: 'Етика взаємодії', text: 'Шлях без «білого пальта»: без гарантій чудес і без залежності від Майстра. Прозорі межі й повага до вашої свободи.', points: ['без «чудес за 7 днів»', 'межі, правила, прозорість', 'сила і свобода всередині вас'] },
      ],
    },
    reviews: {
      eyebrow: 'Відгуки',
      title: 'Що кажуть ті, хто пройшов шлях',
      prev: 'Попередній відгук',
      next: 'Наступний відгук',
      alias: 'ім’я змінено',
      items: [
        { name: 'Олександр', role: 'підприємець', date: 'Липень 2017', text: 'Я прийшов у стані перевантаження, з постійною напругою і складністю в рішеннях, а вже з перших сесій відчув більше ясності та внутрішньої опори. Шена вміє дуже точно бачити суть запиту, без зайвих слів і без «магічного» пафосу.' },
        { name: 'Ірина', role: 'мама трьох дітей', date: 'Жовтень 2022', text: 'З трьома дітьми я настільки звикла жити «на автоматі», що майже перестала чути себе. Шена дуже м’яко, але глибоко провела мене через практики, де я знову відчула тишу, тіло і свою внутрішню силу.' },
        { name: 'Марина', role: 'спортсменка', date: 'Січень 2024', text: 'Шена допомогла мені побачити глибші причини мого стану і дала практики, які реально працюють не тільки в моменті, а й у повсякденності. Я відчула більше балансу, впевненості та контакту з собою.' },
      ],
    },
    member: {
      eyebrow: 'Коло Шени',
      title: 'Практика щодня, поруч з Майстром',
      text: 'Закрите коло для тих, хто хоче не прочитати про зміни, а прожити їх.',
      items: ['Закритий Telegram-канал з медитаціями й дихальними практиками', 'Живі ефіри з Шеною двічі на місяць', 'Знижка на ретрити й індивідуальні сесії'],
      price: '[ ціна ] грн / міс',
      action: 'Приєднатися до Кола',
    },
    events: {
      eyebrow: 'Події',
      title: 'Найближчі зустрічі',
      items: [
        { date: '[ дата ] · Сатсанг', title: 'Сатсанг онлайн', place: 'Zoom · 19:00' },
        { date: '[ дата ] · Лекція', title: 'Стан як база рішень', place: 'Київ' },
        { date: '[ дата ] · Ретрит', title: 'Ретрит, 3,5 дні', place: '[ локація ] · від $750' },
      ],
      action: 'Зареєструватися',
    },
    shop: {
      eyebrow: 'Магазин',
      title: 'Книги, карти й чай',
      ebookLabel: 'Електронна версія',
      zsu: '22% йде на підтримку ЗСУ',
      text: 'Онлайн-оплата з’явиться згодом. Поки що замовлення через Telegram-бот.',
      items: [
        { id: 'kintsugi-e', badge: 'Готова', title: '«Кінцугі», електронна', text: 'Книга Шени у форматах PDF і EPUB.', price: '444 грн', action: 'Замовити' },
        { id: 'kintsugi-p', badge: 'Передзамовлення', title: '«Кінцугі», паперова', text: 'З автографом. Відправка після друку.', price: '888 грн', action: 'Передзамовити' },
        { id: 'neurocompass', title: 'Карти «Нейрокомпас»', text: 'Авторська МАК-колода з інструкцією.', price: '1369 грн', action: 'Детальніше', href: 'neurocompass' },
        { id: 'tea', badge: '№ 001–100', title: 'Shena Tea, 100 г', text: 'Нумерована авторська упаковка. Два сорти.', price: '1111 грн', action: 'Замовити' },
      ],
    },
    rules: {
      eyebrow: 'Етика',
      title: 'Правила співпраці',
      text: 'Прозорі межі, відповідальність, повага, чесність, етика.',
      items: [
        { title: 'Прозорі межі', text: 'Заздалегідь узгоджуємо формат, час, правила взаємодії та межі відповідальності сторін.' },
        { title: 'Особиста відповідальність', text: 'Результат залежить від вашої готовності практикувати, бути чесними й включеними в процес.' },
        { title: 'Повага у взаємодії', text: 'Співпраця без знецінення, тиску, маніпуляцій і порушення особистих кордонів.' },
        { title: 'Етика і конфіденційність', text: 'Усе, що відбувається в роботі, зберігається бережно, приватно й з повагою.' },
      ],
    },
    faq: {
      eyebrow: 'Питання',
      title: 'Відповіді перед першим кроком',
      text: 'Усі консультації проходять на засадах повної конфіденційності. Відповідаємо протягом 24 годин.',
      items: [
        { q: 'Чи працює Шена лише в одному місті чи країні?', a: 'Онлайн: індивідуальні сесії, менторство, групи в Telegram. Офлайн: ретрити, живі практики, камерні формати залежно від календаря. Географія не обмежує процес, головне ваш стан і запит.' },
        { q: 'Скільки триває робота і коли з’являється результат?', a: 'Стан може змінитися вже на сесії: полегшення, тиша, ясність, опора. Стійкі зміни потребують інтеграції: зазвичай це цикл (пакет сесій, курс або ретрит) і впровадження в життя. Шена не продає «чудес за 7 днів».' },
        { q: 'З чим можна прийти?', a: 'Найчастіші запити: вигорання і втома, тривога, втрата сенсів, провина й тінь, самознецінення, внутрішні конфлікти, перехідні періоди, потреба в опорі й ясності. Для бізнесу: стан власника як база рішень і процесів.' },
        { q: 'Як записатися на консультацію, курс чи ретрит?', a: 'Залиште заявку через [[форму запису]]: оберіть послугу й залиште контакти, і Шена зв’яжеться з вами особисто. Якщо не знаєте, що обрати, позначте «Інше / ще не знаю», і ми підкажемо найкращий формат: 1:1, менторство, група чи ретрит.' },
        { q: 'Що, якщо в мене нестандартний запит?', a: 'Це нормально. Шена працює не під шаблон, а під задачу. Можна зібрати індивідуальний маршрут: практика, робота зі сценаріями, тілесна опора й інтеграція. Важливо одне: чесний запит і готовність до процесу.' },
        { q: 'Де знайти додаткові матеріали?', a: 'Instagram і TikTok @master.shena: короткі сенси. Telegram: глибина, практики, ефіри, групи. YouTube: довгі розмови й роз’яснення. Також є авторські продукти: книги, МАК-карти «Нейрокомпас», аудіопрактики.' },
      ],
    },
  },

  en: {
    announce: {
      label: 'Registration open',
      text: 'Retreat, 3.5 days · [ N ] places left',
    },
    hero: {
      trust: '25+ years of practice · online and in person',
      titleA: 'Return to stillness, clarity',
      titleB: 'and inner support',
      lead:
        'Master Shena, spiritual mentor. Meditation, breathwork, body work and work with subconscious patterns, to move from exhaustion and anxiety to wholeness and a living connection with yourself.',
      secondary: 'Free practice',
      tagName: 'Shena Dji',
      tagRole: 'Spiritual mentor',
      tagBadge: 'Online and in person',
      photoAlt: 'Shena Dji on the seashore at sunset, hands joined above her head',
    },
    stats: [
      { n: '25+', label: 'years of personal practice' },
      { n: '15+', label: 'years of working with people' },
      { n: '15+', label: 'countries clients come from' },
      { n: '500+', label: 'program students' },
      { n: '5000+', label: 'clients in total' },
    ],
    requests: {
      eyebrow: 'What brings people here',
      title: 'What is on your mind right now?',
      fits: "What may help",
      cta: "Write to Shena",
      courseLabel: "Course",
      courseTitle: "The Path of 24 Runes",
      courseText: "Shena’s learning program: runes as a language of change and inner choice",
      close: "Collapse",
      items: [
        { id: "burnout", name: "Burnout and fatigue", title: "When you have no strength even to rest", text: "Burnout is rarely cured by a holiday: the body rests, but the tension inside remains. Shena starts with your state: breathing, body practice and silence restore your resources, and then together you look at what exactly drains you and what can change.", quote: "First we restore your footing, then decisions.", formats: ["Individual session", "Free meditation “Return to Silence”", "Retreat for deep restoration"] },
        { id: "anxiety", name: "Anxiety", title: "When thoughts run faster than you", text: "Anxiety doesn’t need to be defeated by force. Shena teaches you to notice it in the body, ground yourself with the breath and return to the moment. Gradually a space appears between event and reaction, and with it calm and clarity.", quote: "Practices you can do on your own every day.", formats: ["Individual session", "Mentoring with regular practice", "Free meditation"] },
        { id: "meaning", name: "Loss of meaning", title: "When you have everything, but no joy", text: "Losing meaning often means the old answers have stopped working. It is not a breakdown but an invitation to look at your path again. Together with Shena you search for what is truly alive for you, and the Bazi chart helps you see your natural strengths and cycles.", quote: "Not new goals, but honest contact with yourself.", formats: ["Individual session", "Bazi chart reading", "Neurocompass for self-guided work"], course: true },
        { id: "shadow", name: "Guilt and shadow", title: "What we hide from ourselves", text: "Guilt, shame and “unacceptable” feelings take a lot of strength while we don’t see them. Shena works gently with subconscious patterns: without blame and without hurry, in a safe space where you can look at the shadow and regain your wholeness.", quote: "Confidential, with respect for your boundaries.", formats: ["Individual session", "Mentoring from 3 months"] },
        { id: "worth", name: "Self-devaluation", title: "When the inner critic is louder than you", text: "The habit of belittling yourself usually has old roots. In sessions you learn to hear your own voice apart from the voices you once absorbed, and to lean on what is already in you. Self-respect grows from practice, not from affirmations.", quote: "Support from within, not from others’ approval.", formats: ["Individual session", "Groups", "Neurocompass"] },
        { id: "conflict", name: "Inner conflicts", title: "When one part wants and another holds back", text: "“I want to but can’t”, “I should but don’t want to”: this is how parts of us with different needs speak. Shena helps you hear each of them and find a solution that doesn’t break you from within. The Neurocompass metaphorical cards show such conflicts clearly.", quote: "Come to terms with yourself, not defeat yourself.", formats: ["Individual session", "Neurocompass", "Groups"], course: true },
        { id: "transition", name: "A time of transition", title: "When the old has ended and the new hasn’t begun", text: "A move, divorce, loss, a change of job or age: in a time of transition the ground shakes. Shena helps you live through it consciously, find footing in the moment and see where your path leads. A Bazi chart reading shows which periods favour decisions.", quote: "Go through change without losing yourself.", formats: ["Individual session", "Bazi chart reading", "Retreat"], course: true },
        { id: "founder", name: "The founder’s inner state", title: "Your state becomes your company’s decisions", text: "A founder carries responsibility for people, money and direction, and inner tension quietly turns into decisions. Shena works with your state as the foundation: silence, clarity and balance help you see the situation more calmly and act from support, not fear.", quote: "State first, then clarity, then decisions.", formats: ["Mentoring from 3 months", "Individual session", "Bazi chart reading for decisions"] },
      ],
    },
    programs: {
      eyebrow: 'Programs',
      title: 'Choose your format',
      text: 'From a single session to deep immersion. Not sure where to start? Describe your request and we will suggest a format.',
      pick: 'Help me choose',
      items: [
        { id: 'individual', icon: 'person', badge: 'Most popular', meta: ['1:1', '60–90 min', 'online / in person'], title: 'Individual sessions', text: 'Deep personal work with your inner state, your request and inner change.', price: '[ price ] UAH', action: 'Book' },
        { id: 'bazi', icon: 'bazi', badge: 'Separate format', meta: ['1:1', 'reading + PDF', 'online'], title: 'BaZi chart reading', text: 'The Four Pillars of your birth date and time: strengths, cycles and good periods for decisions.', price: '[ price ] UAH', action: 'Book' },
        { id: 'mentoring', icon: 'house', meta: ['guidance', 'from 3 months', 'online'], title: 'Mentoring', text: 'Practice, the support of a circle and gradual integration of change into life.', price: '[ price ] UAH / month', action: 'Details' },
        { id: 'groups', icon: 'group', meta: ['group', '[ N ] weeks', 'Telegram + live calls'], title: 'Groups', text: 'Structured guidance, clear decisions and deep alignment of direction.', price: '[ price ] UAH', action: 'Details' },
        { id: 'retreat', icon: 'mountain', meta: ['3.5 days', 'up to 15+ people', 'Ukraine / abroad'], title: 'Retreat', text: 'Intensive immersion, restoring your resources and transformation through practice.', price: 'from $750', action: 'Details' },
        { id: 'tea', icon: 'tea', meta: ['1–8 people', '2 hours', 'in person'], title: 'Tea ceremony', text: 'A slow mindfulness practice with tea. For couples, friends and teams.', price: '[ price ] UAH', action: 'Order' },
      ],
    },
    learning: {
      eyebrow: 'Learning programs',
      title: 'Learn from the Master',
      text: 'Shena’s own programs, at your own pace. A personal learning space is coming soon.',
      runes: { badge: 'Coming soon', title: '24 Runes', text: 'A learning program on the 24 runes: meanings, practice and working with the symbol. In development.', action: 'Be the first to know' },
      neuro: { badge: 'Metaphor cards', title: 'Neurocompass', text: 'Shena’s own deck of metaphorical cards for self-practice and work with a specialist.', action: 'Learn more' },
    },
    free: {
      eyebrow: 'Free',
      title: 'Meditations for returning to stillness',
      text: 'Practices from Shena, to feel her method for yourself. Leave your name and email and the page with the practices opens right away.',
      items: ['Spirit Meditation', 'Strength Meditation', 'Compass Practice', 'Quantum DAO Meditation (English)'],
      action: 'Get the practices',
      photoAlt: 'Shena Dji meditating on a terrace',
    },
    about: {
      eyebrow: 'About Shena',
      title: 'Shena Dji',
      subtitle: 'Spiritual mentor, master of inner state and guide through deep transformation',
      paragraphs: [
        'Shena works where meditation, breathwork, body work and tools for subconscious patterns meet.',
        'Her approach brings together spiritual tradition, psychological maturity and practical integration of change into everyday life.',
        'At the heart of her work are not “quick answers” but a person’s return to inner stillness, clarity and support.',
      ],
      also: 'Shena is also an author, a tea master and a poet.',
      photoAlt: 'Black and white portrait of Shena Dji',
    },
    why: {
      eyebrow: 'Why Shena Dji',
      title: 'A space for honest, effective transformation',
      items: [
        { title: 'Depth of experience', text: '25+ years of personal practice and 15+ years of working with people. Only lived experience that works in real life.', points: ['25+ years of practice', '15+ years with people', 'tools integrated into life'] },
        { title: 'State as the foundation', text: 'We do not collect knowledge “in the head”, we change the state. Stillness, clarity, support and balance become the point where decisions and action are born.', points: ['state, then clarity, then decisions', 'practice as inner action', 'integration without cult or illusion'] },
        { title: 'Ethics of interaction', text: 'No promises of miracles and no dependence on the Master. Clear boundaries and respect for your freedom.', points: ['no “miracles in 7 days”', 'boundaries, rules, transparency', 'strength and freedom within you'] },
      ],
    },
    reviews: {
      eyebrow: 'Testimonials',
      title: 'From those who have walked the path',
      prev: 'Previous testimonial',
      next: 'Next testimonial',
      alias: 'name changed',
      items: [
        { name: 'Oleksandr', role: 'entrepreneur', date: 'July 2017', text: 'I came overloaded, constantly tense and struggling with decisions, and from the very first sessions I felt more clarity and inner support. Shena sees the core of a request very precisely, without extra words and without “magical” pathos.' },
        { name: 'Iryna', role: 'mother of three', date: 'October 2022', text: 'With three children I had got so used to living on autopilot that I almost stopped hearing myself. Shena gently but deeply guided me through practices where I felt stillness, my body and my inner strength again.' },
        { name: 'Maryna', role: 'athlete', date: 'January 2024', text: 'Shena helped me see the deeper causes of my state and gave me practices that really work, not only in the moment but in everyday life. I feel more balance, confidence and connection with myself.' },
      ],
    },
    member: {
      eyebrow: 'Shena’s Circle',
      title: 'Daily practice, close to the Master',
      text: 'A closed circle for those who want to live change, not just read about it.',
      items: ['Private Telegram channel with meditations and breathwork', 'Live calls with Shena twice a month', 'Discounts on retreats and individual sessions'],
      price: '[ price ] UAH / month',
      action: 'Join the Circle',
    },
    events: {
      eyebrow: 'Events',
      title: 'Upcoming gatherings',
      items: [
        { date: '[ date ] · Satsang', title: 'Online satsang', place: 'Zoom · 19:00 Kyiv' },
        { date: '[ date ] · Talk', title: 'State as the basis of decisions', place: 'Kyiv' },
        { date: '[ date ] · Retreat', title: 'Retreat, 3.5 days', place: '[ location ] · from $750' },
      ],
      action: 'Register',
    },
    shop: {
      eyebrow: 'Shop',
      title: 'Books, cards and tea',
      ebookLabel: 'E-book',
      zsu: '22% goes to support the Armed Forces of Ukraine',
      text: 'Online payment is coming later. For now, orders go through the Telegram bot.',
      items: [
        { id: 'kintsugi-e', badge: 'Available', title: '“Kintsugi”, e-book', text: 'Shena’s book in PDF and EPUB (Ukrainian).', price: '444 UAH', action: 'Order' },
        { id: 'kintsugi-p', badge: 'Pre-order', title: '“Kintsugi”, paperback', text: 'Signed. Ships after printing.', price: '888 UAH', action: 'Pre-order' },
        { id: 'neurocompass', title: '“Neurocompass” cards', text: 'Shena’s own metaphor card deck with a guide.', price: '1369 UAH', action: 'Learn more', href: 'neurocompass' },
        { id: 'tea', badge: 'No. 001–100', title: 'Shena Tea, 100 g', text: 'Numbered signature packaging. Two blends.', price: '1111 UAH', action: 'Order' },
      ],
    },
    rules: {
      eyebrow: 'Ethics',
      title: 'How we work together',
      text: 'Clear boundaries, responsibility, respect, honesty, ethics.',
      items: [
        { title: 'Clear boundaries', text: 'We agree in advance on the format, timing, rules of interaction and each side’s responsibility.' },
        { title: 'Personal responsibility', text: 'The result depends on your readiness to practise and to be honest and present in the process.' },
        { title: 'Respect', text: 'Work without devaluation, pressure, manipulation or crossing personal boundaries.' },
        { title: 'Ethics and confidentiality', text: 'Everything that happens in our work is kept with care, privately and respectfully.' },
      ],
    },
    faq: {
      eyebrow: 'Questions',
      title: 'Answers before the first step',
      text: 'All consultations are fully confidential. We reply within 24 hours.',
      items: [
        { q: 'Does Shena work in only one city or country?', a: 'Online: individual sessions, mentoring, groups in Telegram. In person: retreats, live practices and small formats, depending on the calendar. Geography does not limit the process, what matters is your state and your request.' },
        { q: 'How long does the work take and when do results come?', a: 'Your state can change during a single session: relief, stillness, clarity, support. Lasting change needs integration, usually a cycle (a set of sessions, a course or a retreat) and bringing it into life. Shena does not sell “miracles in 7 days”.' },
        { q: 'What can I come with?', a: 'The most common requests: burnout and fatigue, anxiety, loss of meaning, guilt and shadow, self-devaluation, inner conflicts, times of transition, a need for support and clarity. For business: the founder’s state as the basis of decisions.' },
        { q: 'How do I book a consultation, course or retreat?', a: 'Send a request through the [[booking form]]: choose a service and leave your contacts, and Shena will get in touch with you personally. If you are not sure what to choose, pick “Something else / not sure yet” and we will suggest the best format: 1:1, mentoring, a group or a retreat.' },
        { q: 'What if my request is unusual?', a: 'That is fine. Shena works with the task, not a template. Together you can build an individual path: practice, work with patterns, body support and integration. What matters is an honest request and readiness for the process.' },
        { q: 'Where can I find more materials?', a: 'Instagram and TikTok @master.shena for short insights. Telegram for depth, practices, live calls and groups. YouTube for long conversations. There are also Shena’s own products: books, the “Neurocompass” cards and audio practices.' },
      ],
    },
  },
} as const;
