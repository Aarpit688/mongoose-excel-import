import express from 'express'
import multer from 'multer'
import { importSheet } from '../src/index.js'

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })

const form = `
<form method="post" enctype="multipart/form-data">
  <input type="file" name="file" accept=".xlsx" required>
  <button formaction="/check">Check (saves nothing)</button>
  <button formaction="/errors">Download error file (saves nothing)</button>
  <button formaction="/import">Import</button>
</form>`

export function createApp(model) {
  const app = express()

  // Other websites open in your browser must not be able to post here.
  app.use((req, res, next) => {
    const local = ['127.0.0.1', 'localhost'].includes(req.hostname)
    const origin = req.get('origin')
    if (local && (!origin || origin === `http://${req.get('host')}`)) return next()
    res.status(403).json({ error: 'Request from another site refused' })
  })
  const run = (req, dryRun) => {
    if (!req.file) throw new Error('Choose an .xlsx file')
    return importSheet(req.file.buffer, {
      model,
      columns: {
        name: ['Name', 'Employee Name'],
        email: ['Email', 'E-mail ID'],
        joiningDate: ['Joining Date', 'DOJ'],
      },
      matchBy: 'email',
      dryRun,
    })
  }
  const report = ({ errorFile, ...rest }) => rest

  app.get('/', (req, res) => res.send(form))
  app.post('/check', upload.single('file'), async (req, res) => res.json(report(await run(req, true))))
  app.post('/import', upload.single('file'), async (req, res) => res.json(report(await run(req, false))))
  app.post('/errors', upload.single('file'), async (req, res) => {
    const { errorFile } = await run(req, true)
    if (!errorFile) return res.send('No errors in this file')
    res.attachment('errors.xlsx').send(errorFile)
  })
  app.use((err, req, res, next) => res.status(400).json({ error: err.message }))

  return app
}
