import "dotenv/config";
import app from "./src/app.js";

// vercel uses the export, local uses listen
if (!process.env.VERCEL) {
  const port = process.env.PORT || 8000;
  app.listen(port, () => console.log(`Server running on ${port}`));
}

export default app;
