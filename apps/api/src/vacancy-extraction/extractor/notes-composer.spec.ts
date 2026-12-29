import { ExtractionLanguage } from '../enums/extraction-language.enum.js';
import type { VacancyFacts } from '../interfaces/vacancy-facts.interface.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { NotesComposer } from './notes-composer.js';
import { TextLimiter } from './text-limiter.js';

/** Facts of a vacancy that says nothing; tests override only the fields they need. */
const NO_FACTS: VacancyFacts = {
  status: null,
  location: null,
  employment: null,
  salary: null,
  published: null,
  deadline: null,
  startDate: null,
  requirements: [],
  tech: [],
  advantages: [],
  tasks: [],
  offer: [],
  other: [],
};

/** A 190-character filler; with its number, every item is 192 characters long. */
const FILLER = 'x'.repeat(190);

/** Fifteen technologies that no requirement names: the most the notes show in one list. */
const FIFTEEN_TOOLS = Array.from(
  { length: 15 },
  (_, index) => `Tool ${index + 1}`,
);

/** Nine items of 192 characters each, for the removal tests. */
const NUMBERED_ITEMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(
  (number) => `${number} ${FILLER}`,
);

/** A 178-character filler; with its number, every requirement is 180 characters long. */
const LONG_TEXT = 'x'.repeat(178);

/** Eight requirements of 180 characters each, for the test that restores a technology. */
const LONG_REQUIREMENTS = ['1', '2', '3', '4', '5', '6', '7', '8'].map(
  (number) => `${number} ${LONG_TEXT}`,
);

/** Fifty items of 200 characters each, with distinct labels, for the timing test. */
function buildLongItems(prefix: string): string[] {
  return Array.from({ length: 50 }, (_, index) => {
    const label = `${prefix} ${index + 1} `;
    return label + 'x'.repeat(200 - label.length);
  });
}

describe('NotesComposer', () => {
  let composer: NotesComposer;

  beforeEach(() => {
    composer = new NotesComposer(new TextLimiter());
  });

  describe('NotesComposer.compose', () => {
    it('writes the given fields in table order, with bullet lists set off by blank lines', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: 'Tampere office, partly remote',
        employment: 'Permanent, full-time',
        deadline: '30.4.2027',
        requirements: ['Experience with REST APIs'],
        tech: ['Java', 'Kotlin'],
        tasks: ['Developing backend services'],
        offer: ['Flexible working hours'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Location:** Tampere office, partly remote\n' +
          '**Employment:** Permanent, full-time\n' +
          '**Deadline:** 30.4.2027\n' +
          '\n' +
          '**Requirements**\n' +
          '- Experience with REST APIs\n' +
          '\n' +
          '**Tech:** Java, Kotlin\n' +
          '\n' +
          '**Tasks**\n' +
          '- Developing backend services\n' +
          '\n' +
          '**Offer:** Flexible working hours',
      );
    });

    it('writes all thirteen fields with their labels, in table order', () => {
      // Arrange
      const facts: VacancyFacts = {
        status: 'Closed for applications',
        location: 'Helsinki',
        employment: 'Permanent',
        salary: '4,000 EUR per month',
        published: '1.12.2026',
        deadline: '30.1.2027',
        startDate: 'Flexible',
        requirements: ['Three years of backend development'],
        tech: ['Python'],
        advantages: ['Kubernetes experience'],
        tasks: ['Building APIs'],
        offer: ['Training budget'],
        other: ['Relocation support'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Status:** Closed for applications\n' +
          '**Location:** Helsinki\n' +
          '**Employment:** Permanent\n' +
          '**Salary:** 4,000 EUR per month\n' +
          '**Published:** 1.12.2026\n' +
          '**Deadline:** 30.1.2027\n' +
          '**Start date:** Flexible\n' +
          '\n' +
          '**Requirements**\n' +
          '- Three years of backend development\n' +
          '\n' +
          '**Tech:** Python\n' +
          '**Advantages:** Kubernetes experience\n' +
          '\n' +
          '**Tasks**\n' +
          '- Building APIs\n' +
          '\n' +
          '**Offer:** Training budget\n' +
          '**Other:** Relocation support',
      );
    });

    it('writes a single field as one labelled line', () => {
      // Arrange
      const facts: VacancyFacts = { ...NO_FACTS, location: 'Helsinki' };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe('**Location:** Helsinki');
    });

    it('returns null notes when no fact is left', () => {
      // Arrange
      const facts: VacancyFacts = NO_FACTS;

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result).toEqual({ notes: null, shortened: false });
    });

    it('leaves out blank text values and blank list items', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: '   ',
        deadline: '30.1.2027',
        tasks: ['   ', ''],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe('**Deadline:** 30.1.2027');
    });

    it('starts and ends without a blank line when a bullet list comes first and last', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Python'],
        tasks: ['Building APIs'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Requirements**\n- Python\n\n**Tasks**\n- Building APIs',
      );
    });

    it('writes the fields in table order whatever order the facts are given in', () => {
      // Arrange
      const facts: VacancyFacts = {
        other: ['Relocation support'],
        offer: ['Training budget'],
        tasks: [],
        advantages: [],
        tech: [],
        requirements: [],
        startDate: null,
        deadline: '30.1.2027',
        published: null,
        salary: null,
        employment: null,
        location: 'Helsinki',
        status: null,
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Location:** Helsinki\n' +
          '**Deadline:** 30.1.2027\n' +
          '**Offer:** Training budget\n' +
          '**Other:** Relocation support',
      );
    });

    it('drops a technology that a requirement names as a whole word with the same case', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Experience with Java'],
        tech: ['Java', 'Kotlin'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Requirements**\n- Experience with Java\n\n**Tech:** Kotlin',
      );
    });

    it('keeps a technology that a requirement names only in another case', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Experience with java'],
        tech: ['Java'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Requirements**\n- Experience with java\n\n**Tech:** Java',
      );
    });

    it('drops every technology that a requirement names, including C#, C++, Node.js, .NET and Java', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Experience with C#, C++, Node.js, .NET and Java.'],
        tech: ['C#', 'C++', 'Node.js', '.NET', 'Java'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Requirements**\n- Experience with C#, C++, Node.js, .NET and Java.',
      );
    });

    it.each([
      [
        'Willingness to go on call',
        'Go',
        '**Requirements**\n- Willingness to go on call\n\n**Tech:** Go',
      ],
      [
        'You can start in spring 2027',
        'Spring',
        '**Requirements**\n- You can start in spring 2027\n\n**Tech:** Spring',
      ],
      [
        'Experience with R&D',
        'R',
        '**Requirements**\n- Experience with R&D\n\n**Tech:** R',
      ],
      [
        'Experience with Objective-C',
        'C',
        '**Requirements**\n- Experience with Objective-C\n\n**Tech:** C',
      ],
    ])(
      'keeps the technology when the requirement shows it only beside another name: %s',
      (requirement, technology, expected) => {
        // Arrange
        const facts: VacancyFacts = {
          ...NO_FACTS,
          requirements: [requirement],
          tech: [technology],
        };

        // Act
        const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

        // Assert
        expect(result.notes).toBe(expected);
      },
    );

    it('shows a technology that only the sixteenth requirement names, and marks the notes shortened', () => {
      // Arrange
      const requirements = Array.from(
        { length: 15 },
        (_, index) => `Requirement ${index + 1}`,
      );
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: [...requirements, 'Experience with Kafka'],
        tech: ['Kafka'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result).toEqual({
        notes:
          '**Requirements**\n' +
          requirements.map((requirement) => `- ${requirement}`).join('\n') +
          '\n\n**Tech:** Kafka',
        shortened: true,
      });
    });

    it('composes the largest cleaned input in under 500 milliseconds', () => {
      // Arrange
      const facts: VacancyFacts = {
        status: 'a'.repeat(200),
        location: 'a'.repeat(200),
        employment: 'a'.repeat(200),
        salary: 'a'.repeat(200),
        published: 'a'.repeat(200),
        deadline: 'a'.repeat(200),
        startDate: 'a'.repeat(200),
        requirements: buildLongItems('Requirement'),
        tech: buildLongItems('Technology'),
        advantages: buildLongItems('Advantage'),
        tasks: buildLongItems('Task'),
        offer: buildLongItems('Offer'),
        other: buildLongItems('Other'),
      };

      // Act
      const started = performance.now();
      composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(performance.now() - started).toBeLessThan(500);
    });

    it('keeps a sixteenth technology that a requirement names and does not mark the notes shortened', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Experience with Java'],
        tech: [...FIFTEEN_TOOLS, 'Java'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result).toEqual({
        notes:
          '**Requirements**\n- Experience with Java\n\n' +
          '**Tech:** Tool 1, Tool 2, Tool 3, Tool 4, Tool 5, Tool 6, Tool 7, Tool 8, Tool 9, Tool 10, Tool 11, Tool 12, Tool 13, Tool 14, Tool 15',
        shortened: false,
      });
    });

    it('keeps a technology that a requirement only contains inside another name', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: [
          'Experience with JavaScript, Node.js, ASP.NET, C# and C++ APIs',
        ],
        tech: ['Java', 'Node', 'C', '.NET'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Requirements**\n' +
          '- Experience with JavaScript, Node.js, ASP.NET, C# and C++ APIs\n' +
          '\n' +
          '**Tech:** Java, Node, C, .NET',
      );
    });

    it('drops repeated items of one list, ignoring case, and keeps the first spelling', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tech: ['Python', 'python'],
        tasks: ['Build APIs', 'build apis', 'Write tests'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Tech:** Python\n\n**Tasks**\n- Build APIs\n- Write tests',
      );
    });

    it('cuts a text value that is too long at a word boundary', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: 'Office '.repeat(25).trimEnd(),
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(`**Location:** ${'Office '.repeat(22)}Office`);
    });

    it('cuts a list item that is too long at a word boundary', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tasks: ['Task '.repeat(45).trimEnd()],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(`**Tasks**\n- ${'Task '.repeat(39)}Task`);
    });

    it('keeps the first fifteen items of a list and drops the rest', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        other: [
          'Fact 1',
          'Fact 2',
          'Fact 3',
          'Fact 4',
          'Fact 5',
          'Fact 6',
          'Fact 7',
          'Fact 8',
          'Fact 9',
          'Fact 10',
          'Fact 11',
          'Fact 12',
          'Fact 13',
          'Fact 14',
          'Fact 15',
          'Fact 16',
        ],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Other:** Fact 1; Fact 2; Fact 3; Fact 4; Fact 5; Fact 6; Fact 7; Fact 8; Fact 9; Fact 10; Fact 11; Fact 12; Fact 13; Fact 14; Fact 15',
      );
    });

    it('counts repeated items before the item limit, so fifteen unique items are all kept', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tasks: [
          'A',
          'a',
          'B',
          'C',
          'D',
          'E',
          'F',
          'G',
          'H',
          'I',
          'J',
          'K',
          'L',
          'M',
          'N',
          'O',
        ],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Tasks**\n- A\n- B\n- C\n- D\n- E\n- F\n- G\n- H\n- I\n- J\n- K\n- L\n- M\n- N\n- O',
      );
    });

    it('removes whole items from the end of other first when the text is too long', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: 'Helsinki',
        salary: '4,000 EUR',
        deadline: '30.1.2027',
        other: NUMBERED_ITEMS,
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Location:** Helsinki\n' +
          '**Salary:** 4,000 EUR\n' +
          '**Deadline:** 30.1.2027\n' +
          `**Other:** ${NUMBERED_ITEMS.slice(0, 7).join('; ')}`,
      );
    });

    it('removes the other list before it touches the offer list', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        offer: NUMBERED_ITEMS,
        other: ['Relocation support'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        `**Offer:** ${NUMBERED_ITEMS.slice(0, 7).join('; ')}`,
      );
    });

    it('joins one-line list items with "; " so items that hold commas stay apart, and keeps ", " for technologies', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tech: ['Java', 'Kotlin'],
        advantages: ['Kubernetes, Helm experience'],
        offer: ['Flexible hours, remote days', 'Training budget, books'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        '**Tech:** Java, Kotlin\n' +
          '**Advantages:** Kubernetes, Helm experience\n' +
          '**Offer:** Flexible hours, remote days; Training budget, books',
      );
    });

    it('restores a technology when the requirement that names it is removed for length', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: [...LONG_REQUIREMENTS, 'Experience with Java'],
        tech: ['Java'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes).toBe(
        `**Requirements**\n${LONG_REQUIREMENTS.map((requirement) => `- ${requirement}`).join('\n')}\n\n**Tech:** Java`,
      );
    });

    it('never returns more than 1,500 characters, even for the largest input', () => {
      // Arrange
      const longText = 'Detail '.repeat(40);
      const longItems = Array.from(
        { length: 20 },
        (_, index) => `Item ${index + 1} ${'word '.repeat(45)}`,
      );
      const facts: VacancyFacts = {
        status: longText,
        location: longText,
        employment: longText,
        salary: longText,
        published: longText,
        deadline: longText,
        startDate: longText,
        requirements: longItems,
        tech: longItems,
        advantages: longItems,
        tasks: longItems,
        offer: longItems,
        other: longItems,
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.notes?.length).toBeLessThanOrEqual(
        VACANCY_EXTRACTION_LIMITS.maxNotesLength,
      );
    });
  });

  describe('NotesComposer.compose shortened flag', () => {
    it('is true when a text value is cut to its limit', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: 'Office '.repeat(25).trimEnd(),
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(true);
    });

    it('is true when a list item is cut to its limit', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tasks: ['Task '.repeat(45).trimEnd()],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(true);
    });

    it('is true when items over fifteen are dropped', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        other: Array.from({ length: 16 }, (_, index) => `Fact ${index + 1}`),
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(true);
    });

    it('is true when items are removed to fit the length', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: 'Helsinki',
        other: NUMBERED_ITEMS,
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(true);
    });

    it('is false when repeated items are dropped and nothing else is cut', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tasks: ['Build APIs', 'build apis'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(false);
    });

    it('is false when a technology is left out because a requirement names it', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Experience with Java'],
        tech: ['Java'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(false);
    });

    it('is false when a sixteenth technology is left out because a requirement names it', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        requirements: ['Experience with Java'],
        tech: [...FIFTEEN_TOOLS, 'Java'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(false);
    });

    it('is true when a list has more than fifteen technologies that no requirement names', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        tech: [...FIFTEEN_TOOLS, 'Kotlin'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(true);
    });

    it('is false when the text fits and no fact is cut', () => {
      // Arrange
      const facts: VacancyFacts = {
        ...NO_FACTS,
        location: 'Helsinki',
        tech: ['Python'],
      };

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(false);
    });

    it('is false when there are no notes', () => {
      // Arrange
      const facts: VacancyFacts = NO_FACTS;

      // Act
      const result = composer.compose(facts, ExtractionLanguage.ENGLISH);

      // Assert
      expect(result.shortened).toBe(false);
    });
  });
});
