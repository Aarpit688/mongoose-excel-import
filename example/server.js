import mongoose from 'mongoose'
import { createApp } from './app.js'

const Employee = mongoose.model('ImportExample', new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  joiningDate: { type: Date, required: true },
}))

// Use a test database only.
await mongoose.connect(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/import_test')
createApp(Employee).listen(3000, '127.0.0.1', () => console.log('Open http://127.0.0.1:3000'))
