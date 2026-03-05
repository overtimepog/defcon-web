
// Territory assignments — maps country names to factions
// NATO/Western alliance = player, Soviet/Eastern bloc = enemy
// Unaligned countries get no overlay

export type TerritoryFaction = 'player' | 'enemy' | null;

const PLAYER_COUNTRIES = new Set([
  // NATO core
  'United States of America', 'Canada', 'United Kingdom', 'France', 'Germany',
  'Italy', 'Spain', 'Portugal', 'Netherlands', 'Belgium', 'Luxembourg',
  'Denmark', 'Norway', 'Iceland', 'Greece', 'Turkey',
  // NATO expansion / Western allies
  'Poland', 'Czechia', 'Hungary', 'Romania', 'Bulgaria', 'Croatia',
  'Slovenia', 'Slovakia', 'Estonia', 'Latvia', 'Lithuania',
  'Albania', 'Montenegro', 'Macedonia', 'Kosovo',
  // Other Western-aligned
  'Australia', 'New Zealand', 'Japan', 'South Korea', 'Taiwan',
  'Ireland', 'Sweden', 'Finland', 'Switzerland', 'Austria',
  // Americas (NATO-aligned)
  'Mexico', 'Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru',
  'Venezuela', 'Ecuador', 'Uruguay', 'Paraguay', 'Bolivia',
  'Guatemala', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica',
  'Panama', 'Cuba', 'Dominican Rep.', 'Haiti', 'Jamaica',
  'Puerto Rico', 'Trinidad and Tobago', 'Guyana', 'Suriname',
  'Belize', 'Bahamas', 'Falkland Is.',
  // Oceania
  'Papua New Guinea', 'Fiji', 'Solomon Is.', 'Vanuatu', 'New Caledonia',
  // Greenland (Denmark)
  'Greenland',
]);

const ENEMY_COUNTRIES = new Set([
  // Soviet Union / Russia
  'Russia',
  // Former Soviet states / Eastern bloc
  'Ukraine', 'Belarus', 'Moldova', 'Georgia', 'Armenia', 'Azerbaijan',
  'Kazakhstan', 'Uzbekistan', 'Turkmenistan', 'Tajikistan', 'Kyrgyzstan',
  // Asia (Soviet-aligned / Eastern bloc)
  'China', 'Mongolia', 'North Korea', 'Vietnam', 'Laos', 'Cambodia', 'Myanmar',
  // Middle East / Soviet-leaning
  'Syria', 'Iran', 'Iraq', 'Afghanistan',
  'Yemen', 'Libya', 'Sudan', 'S. Sudan',
  // Africa (Soviet-aligned in Cold War)
  'Egypt', 'Algeria', 'Ethiopia', 'Somalia', 'Somaliland',
  'Angola', 'Mozambique', 'Tanzania', 'Congo', 'Dem. Rep. Congo',
  'Madagascar', 'Mali', 'Guinea', 'Benin',
  'Burkina Faso', 'Chad', 'Niger', 'Nigeria',
  'Cameroon', 'Central African Rep.', 'Eq. Guinea', 'Gabon',
  'Eritrea', 'Djibouti', 'Uganda', 'Rwanda', 'Burundi',
  'Malawi', 'Zambia', 'Zimbabwe', 'Botswana', 'Namibia',
  'South Africa', 'Lesotho', 'eSwatini',
  'Kenya', 'Côte d\'Ivoire', 'Ghana', 'Togo', 'Liberia', 'Sierra Leone',
  'Senegal', 'Gambia', 'Guinea-Bissau', 'Mauritania', 'W. Sahara',
  'Morocco', 'Tunisia',
  // South/Southeast Asia
  'India', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Nepal', 'Bhutan',
  'Indonesia', 'Malaysia', 'Philippines', 'Thailand', 'Brunei', 'Timor-Leste',
  // Middle East
  'Saudi Arabia', 'Oman', 'United Arab Emirates', 'Qatar', 'Kuwait',
  'Jordan', 'Lebanon', 'Israel', 'Palestine', 'N. Cyprus', 'Cyprus',
]);

export function getCountryFaction(name: string): TerritoryFaction {
  if (PLAYER_COUNTRIES.has(name)) return 'player';
  if (ENEMY_COUNTRIES.has(name)) return 'enemy';
  return null;
}
