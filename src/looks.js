// Farben, Räume und Bälle zum Auswählen. "paint" ist die Lackfarbe, "ink" die lesbare Schrift darauf.
export const COLORS = {
  petrol: { name: 'Petrol', paint: '#12868a', ink: '#ffffff', plate: '#0e6d71' },
  koralle: { name: 'Koralle', paint: '#f2583e', ink: '#ffffff', plate: '#c23a22' },
  sonne: { name: 'Sonne', paint: '#ffb914', ink: '#3a2800', plate: '#ffc531' },
  himmel: { name: 'Himmel', paint: '#3f9be8', ink: '#ffffff', plate: '#1f6fb5' },
  kiwi: { name: 'Kiwi', paint: '#79b72c', ink: '#1b2b05', plate: '#94cc4a' },
  himbeere: { name: 'Himbeere', paint: '#d43a7c', ink: '#ffffff', plate: '#b62865' },
  weiss: { name: 'Klinikweiß', paint: '#f0ede6', ink: '#17383a', plate: '#f4f1e8' },
  nacht: { name: 'Nachtdienst', paint: '#2b3350', ink: '#ffffff', plate: '#2b3350' },
};
export const ROOMS = {
  wartezimmer: { name: 'Wartezimmer', light: '#fff1d6', side: -0.7 },
  behandlung: { name: 'Sprechzimmer', light: '#ffdca6', side: 0.8 },
  labor: { name: 'Labor', light: '#ffffff', side: -0.4 },
  nacht: { name: 'Anmeldung', light: '#cfd9ff', side: 0.7 },
};
export const BALLS = { volleyball: { name: 'Volleyball' }, pille: { name: 'Tablette' }, virus: { name: 'Virus' } };
