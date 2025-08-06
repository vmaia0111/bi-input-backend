const fs = require('fs');
const puppeteer = require('puppeteer');

(async () => {
  const htmlContent = fs.readFileSync('X:\\BI-Input\\backend\\templates\\plano_de_voo.html', 'utf8');

  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
  const pdfBuffer = await page.pdf({
    format: 'A4',
    displayHeaderFooter: false,
    margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' }
  });
  

  fs.writeFileSync('plano_de_voo_teste.pdf', pdfBuffer);
  await browser.close();
  console.log('PDF gerado com sucesso!');
})();
 