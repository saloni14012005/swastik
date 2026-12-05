'use strict';

/**
 * Central company configuration.
 *
 * Every value the client will eventually replace (address, phone, email,
 * map URL, social links) lives here — no hard-coded placeholders scattered
 * through the HTML.
 *
 * Values come from .env and fall back to clearly marked placeholders so we
 * never invent a real address, phone number or email for the company.
 */

function placeholder(envValue, fallback) {
  const value = envValue && envValue.trim() ? envValue.trim() : '';
  return value || fallback;
}

module.exports = {
  companyName: placeholder(process.env.COMPANY_NAME, 'Swastik Architects'),
  tagline: placeholder(process.env.COMPANY_TAGLINE, 'Where You Dream, We Build.'),
  phone: placeholder(process.env.PHONE, '[9234565445]'),
  email: placeholder(process.env.EMAIL, '[swastik14@gmail.com]'),
  address: placeholder(process.env.OFFICE_ADDRESS, '[OFFICE ADDRESS]'),
  workingHours: placeholder(process.env.WORKING_HOURS, '[Mon - Sat : 10 AM – 6 PM]'),
  mapUrl: placeholder(process.env.GOOGLE_MAPS_EMBED_URL, 'https://www.google.com/maps?q=&output=embed'),
  workingHours: '[Mon - Sat : 10 AM – 6 PM]',
  social: {
    // Placeholders — replace with the real profiles when the client shares them.
    instagram: '',
    facebook: '',
    linkedin: '' 
  },
  services: [
    {
      slug: 'architecture-design',
      icon: 'fa-drafting-compass',
      title: 'Architecture Design',
      description: "Thoughtful architectural solutions designed around the client's vision."
    },
    {
      slug: 'interior-design',
      icon: 'fa-couch',
      title: 'Interior Design',
      description: 'Elegant and functional interiors tailored to lifestyle and requirements.'
    },
    {
      slug: '3d-visualization',
      icon: 'fa-cube',
      title: '3D Visualization',
      description: 'Visualize spaces before construction begins.'
    },
    {
      slug: 'project-planning',
      icon: 'fa-clipboard-list',
      title: 'Project Planning',
      description: 'Detailed planning for efficient project execution.'
    },
    {
      slug: 'construction-management',
      icon: 'fa-helmet-safety',
      title: 'Construction Management',
      description: 'Professional coordination from planning to completion.'
    },
    {
      slug: 'renovation',
      icon: 'fa-hammer',
      title: 'Renovation',
      description: 'Transform existing spaces into modern environments.'
    }
  ]
};
