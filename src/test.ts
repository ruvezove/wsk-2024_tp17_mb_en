import csvParser from "csv-parser";
import { createReadStream } from "fs";

(() => {
    createReadStream('data/places.csv')
    .pipe(csvParser())
    .on('data', data => {
        console.log(`data!!: ${JSON.stringify(data)}`)
    })
    .on('end', () => {
        console.log('end!!');
    });
})();
