import {
  generateSummary,
  PDF_SUMMARY_MAX,
  STRUCTURED_SUMMARY_MAX,
  summarizePdfText,
  summaryCategoryOf,
} from './summary';

describe('summaryCategoryOf', () => {
  it('maps each domain’s post types to its profile', () => {
    expect(summaryCategoryOf('ug_stem_project')).toBe('research');
    expect(summaryCategoryOf('research_paper')).toBe('research');
    expect(summaryCategoryOf('startup_venture')).toBe('venture');
    expect(summaryCategoryOf('problem_statement')).toBe('venture');
    expect(summaryCategoryOf('internship_opening')).toBe('opportunity');
    expect(summaryCategoryOf('freelance_gig')).toBe('opportunity');
    expect(summaryCategoryOf('hackathon')).toBe('event');
    expect(summaryCategoryOf('funding_opportunity')).toBe('event');
    expect(summaryCategoryOf('ecosystem_enablement')).toBe('event');
    expect(summaryCategoryOf('made_up_type')).toBeNull();
  });
});

describe('generateSummary: research documents', () => {
  const paper = [
    'Low-cost Soil Moisture Sensing for Small Farms',
    'Dept. of ECE, Demo Institute of Technology',
    'Abstract—We present a low-cost LoRaWAN soil moisture network for small farms. The network reports readings every ten minutes.',
    'Keywords: IoT, LoRaWAN, agriculture',
    '1. Introduction',
    'Farmers need cheap sensing to plan irrigation.',
    '3. Methodology',
    'Capacitive probes are read by an ESP32 node. Readings are sent over LoRaWAN to a gateway. A Flask dashboard plots the data.',
    '4. Results and Discussion',
    'Field tests over six weeks showed reliable readings in heavy rain. Water use fell by 18 percent on test plots.',
    'References',
    '[1] A. Author, Some paper, 2020.',
  ].join('\n');

  it('builds the three research sections from Abstract, Methodology and Results', () => {
    expect(generateSummary(paper, 'ug_stem_project')).toBe(
      [
        'Abstract & Problem Statement',
        '• We present a low-cost LoRaWAN soil moisture network for small farms.',
        '• The network reports readings every ten minutes.',
        '',
        'Methodology & Technology',
        '• Capacitive probes are read by an ESP32 node.',
        '• Readings are sent over LoRaWAN to a gateway.',
        '• A Flask dashboard plots the data.',
        '',
        'Key Outcomes & Results',
        '• Field tests over six weeks showed reliable readings in heavy rain.',
        '• Water use fell by 18 percent on test plots.',
      ].join('\n'),
    );
  });

  it('never lets References, Keywords or the title block leak in', () => {
    const out = generateSummary(paper, 'thesis');
    expect(out).not.toMatch(/Some paper|IoT, LoRaWAN|Dept\. of ECE|Farmers need/);
  });

  it('uses the Introduction only when there is no abstract or problem section', () => {
    const noAbstract = 'Introduction\nSmall farms over-water their fields. This wastes groundwater every season.\nResults\nWater use fell by a fifth.';
    expect(generateSummary(noAbstract, 'pg_project')).toMatch(/^Abstract & Problem Statement\n• Small farms over-water their fields\./);
  });
});

describe('generateSummary: startup documents', () => {
  it('reads pitch-deck slides, keeping slide lines without full stops as bullets', () => {
    const deck = [
      'AgriSense',
      'Problem',
      'Small farmers lose 30% of yield to poor irrigation timing',
      'Existing sensors cost over Rs 20,000 per acre',
      '',
      'Solution',
      'A Rs 900 soil probe with SMS alerts',
      'Works without smartphones or internet',
      '',
      'Market Size',
      '12 crore smallholder farms in India',
      'Traction',
      '400 farmers in 3 districts on a paid pilot',
      'Business Model',
      'Rs 49 per month subscription per farm',
      'Team',
      'Two founders from agricultural engineering',
    ].join('\n');
    expect(generateSummary(deck, 'startup_venture')).toBe(
      [
        'Value Proposition & Problem',
        '• Small farmers lose 30% of yield to poor irrigation timing',
        '• Existing sensors cost over Rs 20,000 per acre',
        '',
        'Market, Audience & Traction',
        '• 12 crore smallholder farms in India',
        '• 400 farmers in 3 districts on a paid pilot',
        '',
        'Solution & Business Model',
        '• A Rs 900 soil probe with SMS alerts',
        '• Works without smartphones or internet',
        '• Rs 49 per month subscription per farm',
      ].join('\n'),
    );
  });
});

describe('generateSummary: hiring documents', () => {
  it('keeps a job brief’s own bullet lists, with inline and colon headings', () => {
    const brief = [
      'Embedded Systems Intern — Example Labs',
      'About the Role: Help build firmware for our soil sensor nodes over six months.',
      'Key Responsibilities',
      '• Write and test firmware for STM32 boards',
      '• Integrate LoRaWAN radios and power',
      'management on field nodes',
      '• Document test results for each release',
      'Requirements:',
      '- Good C programming and basic electronics',
      '- Familiarity with Git and Linux tools',
      'Perks',
      '- Free lunch on all working days',
    ].join('\n');
    expect(generateSummary(brief, 'internship_opening')).toBe(
      [
        'Role Overview',
        '• Help build firmware for our soil sensor nodes over six months.',
        '',
        'Responsibilities & Deliverables',
        '• Write and test firmware for STM32 boards',
        '• Integrate LoRaWAN radios and power management on field nodes',
        '• Document test results for each release',
        '',
        'Skills & Qualifications',
        '• Good C programming and basic electronics',
        '• Familiarity with Git and Linux tools',
      ].join('\n'),
    );
  });
});

describe('generateSummary: event documents', () => {
  it('groups theme, timeline + eligibility, and submission + judging', () => {
    const rules = [
      'AgriTech Hackathon 2027',
      'Theme',
      'Build open tools that help small farmers save water and money.',
      'Important Dates',
      '1) Registration closes on 10 January 2027',
      '2) The final round runs for 36 hours at the campus',
      'Eligibility: Teams of two to four UG or PG students from any college.',
      'Submission Guidelines',
      'Submit a GitHub link and a three-minute demo video.',
      'Judging Criteria',
      'Impact on farmers carries the highest weight.',
      'Prizes',
      'Rs 5,00,000 in total prizes.',
    ].join('\n');
    expect(generateSummary(rules, 'hackathon')).toBe(
      [
        'Theme & Objectives',
        '• Build open tools that help small farmers save water and money.',
        '',
        'Timeline, Stages & Eligibility',
        '• Registration closes on 10 January 2027',
        '• The final round runs for 36 hours at the campus',
        '• Teams of two to four UG or PG students from any college.',
        '',
        'Submission & Evaluation',
        '• Submit a GitHub link and a three-minute demo video.',
        '• Impact on farmers carries the highest weight.',
      ].join('\n'),
    );
  });
});

describe('generateSummary: fallbacks and limits', () => {
  const plain = 'Project report\nThis report describes the irrigation controller we built for the college farm.';

  it('falls back to the plain summary when no heading of the profile is found', () => {
    expect(generateSummary(plain, 'job_opening')).toBe(summarizePdfText(plain));
  });

  it('falls back to the plain summary for an unknown post type', () => {
    expect(generateSummary('Results\nWater use fell by a fifth on all plots.', 'made_up_type')).toBe(
      'Results Water use fell by a fifth on all plots.',
    );
  });

  it('uses only the profile of the post being written', () => {
    const jobDoc = 'Responsibilities\n• Maintain the lab booking system\n• Train new students on the equipment';
    expect(generateSummary(jobDoc, 'ug_stem_project')).not.toMatch(/Responsibilities & Deliverables/);
    expect(generateSummary(jobDoc, 'job_opening')).toMatch(/^Responsibilities & Deliverables\n• Maintain the lab booking system/);
  });

  it('caps each section at four bullets and the whole text at the limit', () => {
    const many = ['Responsibilities', ...Array.from({ length: 9 }, (_, i) => `• Duty number ${i + 1} for the role`)].join('\n');
    expect(generateSummary(many, 'job_opening').match(/^• /gm)).toHaveLength(4);

    const long = ['Abstract', 'The sensor network keeps working through heavy rain and dust storms. '.repeat(40)].join('\n');
    const out = generateSummary(long, 'research_paper', 300);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out.startsWith('Abstract & Problem Statement\n• ')).toBe(true);
    expect(generateSummary(long, 'research_paper').length).toBeLessThanOrEqual(STRUCTURED_SUMMARY_MAX);
  });

  it('returns nothing for empty text (scanned PDFs)', () => {
    expect(generateSummary('', 'hackathon')).toBe('');
    expect(generateSummary('  \n ', 'hackathon')).toBe('');
  });
});

describe('summarizePdfText (the plain fallback)', () => {
  it('uses the abstract when the PDF has one, up to the introduction', () => {
    const raw = 'Low-cost soil sensors \nAbstract \nWe present a low-cost LoRaWAN soil moisture network for small farms. Field tests over six weeks showed reliable readings\nin heavy rain. \n1. Introduction \nFarmers need cheap sensing. ';
    expect(summarizePdfText(raw)).toBe(
      'We present a low-cost LoRaWAN soil moisture network for small farms. Field tests over six weeks showed reliable readings in heavy rain.',
    );
  });

  it('joins words split by a line-end hyphen', () => {
    expect(summarizePdfText('Abstract\nWe calibrated the senso-\nrs against a lab reference for two weeks.')).toBe(
      'We calibrated the sensors against a lab reference for two weeks.',
    );
  });

  it('cuts long text at a sentence end, within the limit', () => {
    const out = summarizePdfText('The controller switches the pump on when moisture drops below the set point. '.repeat(60));
    expect(out.length).toBeLessThanOrEqual(PDF_SUMMARY_MAX);
    expect(out.endsWith('set point.')).toBe(true);
  });

  it('returns nothing for empty or too-short text', () => {
    expect(summarizePdfText('')).toBe('');
    expect(summarizePdfText('Page 1')).toBe('');
  });
});
