import express from 'express';
import crypto from 'crypto';
import cookie from 'cookie-parser';
import csv from 'csv-parser';
import { createReadStream, createWriteStream, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import poi from './Poi.js';
import multer from 'multer';
import { parse, write } from "fast-csv";

const storage = multer.diskStorage({
    destination: 'uploads/',
    filename: (req, file, cb) => {
        const customName = req.body.name;
        const ext = file.originalname.split(".").pop();
        cb(null, `${customName}.${ext}`);
    }
});

const upload = multer({ storage });

const l = console.log;

const app = express();

app.use(cookie('my-cookies!'));
app.use(express.json());

// ан формат времени, из 5:00 отдаст 300
const unformat = (date: string) => {
    const s = date.split(':');
    return Number(s[1]) + (60 * Number(s[0]));
};

// чтение read
const r = (p: string) => readFileSync(join(__dirname, '../', p), 'utf8');

// запись write 
const w = (p: string, data: any) => writeFileSync(join(__dirname, '../', p), data);

// добав. append
const a = (p: string, data: any) => w(p, `${r(p)}${data}`);

// удалить в csv по id
const delcsv = async (p: string, id: number) => {
    const rows: any[] = [];

    await new Promise<void>((resolve, reject) => {
        createReadStream(p)
            .pipe(parse({ headers: true }))
            .on("error", reject)
            .on("data", (row) => rows.push(row))
            .on("end", resolve);
    });

    const filtered = rows.filter((r) => Number(r.id) !== id);
    if (filtered.length === rows.length) return null;

    const ws = createWriteStream(p);
    write(filtered, { headers: true }).pipe(ws);
};

// обновление значения в csv
const updcsv = async (p: string, id: number, i: number, data: any) => {
    const csv: any = await readcsv(p);

    csv.map((a: any) => {
        if (Number(a.id) === id) {
            const s = a.split(',');
            s[i] = data;

            return s.join(',');
        } else return a;
    });
};

// читать csv
const readcsv = async (p: string) => {
    let arr: any = [];

    const data = await new Promise(resolve => {
        createReadStream(p)
        .pipe(csv())
        .on('data', data => {
            arr.push(data);
        })
        .on('end', () => {
            resolve(arr);
        });
    });

    return data;
};

// созд. хэш
const mkSha1 = (text: any) => crypto.createHash('sha1').update(text).digest('hex');

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// тестовый html для логина
app.get('/', (_, res) => {
    res.sendFile(join(__dirname, '../index.html'));
});

// задание 1
// 1a
app.post('/v1/auth/login', (req, res) => {
    const { username, password } = req.body;

    //вериф на пустоту ['', ''].includes('')
    if ([username.trim(), password.trim()].includes('')) {
        return res.status(401).json({
            message: 'invalid login'
        });
    };

    let userHash = mkSha1(`${username}:${password}`);

    res.status(200)
    .cookie('hash', userHash)
    .cookie('role', 'ADMIN')
    .cookie('username', username)
    .json({
        token: userHash,
        role: 'ADMIN'
    });
});

// 1b
app.get('/v1/auth/logout', (req, res) => {
    //если нет хэша в куки
    if (!req.cookies.hash) {
        return res.status(401).json({
            message: "Unauthorized user"
        });
    };

    res.clearCookie('hash').status(200).json({
        message: 'logout success'
    });
})

// задание 2
// 2a
app.get('/v1/place', async (req, res) => {
    //если нет хэша в куки
    if (!req.cookies.hash) {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const data = await readcsv('data/places.csv');

    res.status(200).json({
        data
    });
});

// 2b
app.get('/v1/place/:id', async (req, res) => {
    const { id } = req.params;

    const data: any = await readcsv('data/places.csv');

    const place = data.filter((a: any) => a.id === id);

    res.status(200).json({
        object: place
    });
});

// 2c
app.post('v1/place', upload.single('image'), (req, res) => {
    if (!req.cookies.hash || req.cookies.role !== 'ADMIN' || !req.file) {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const { name, type, latitude, longitude, open_time, close_time, description } = req.body;

    if (!req.file) {
        return res.status(422).json({
            message: 'Data cannot be processed'
        });
    };

    for (let val of [name, type, open_time, close_time, latitude, longitude]) {
        if (val !== undefined || String(val).trim() !== '') continue;

        return res.status(422).json({
            message: 'Data cannot be processed'
        });
    };

    const places = r('data/places.csv').split('\n');
    const lastId = Number(places[places.length - 1]!.split(',')[0]);

    const calc = new poi().calc({
        //данные из mapinfo.txt
        latitude: 13.772478,
        longitude: 100.482653
    }, {
        latitude: Number(latitude),
        longitude: Number(longitude)
    });

    //id,name,latitude,longitude,x,y,type,image_path,open_time,close_time,description
    a('data/places.csv', `${lastId + 1},${name},${latitude},${longitude},${calc.x},${calc.y},${type},${req.file.filename},${open_time},${close_time},${description ?? ''}`);

    res.status(200).json({
        message: 'Create success'
    });
});

// 2d
app.put('/v1/place/:id', upload.single('image'), (req, res) => {
    const id = Number(req.params.id);

    if (!req.cookies.hash || req.cookies.role !== 'ADMIN') {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    if (!id) {
        return res.status(400).json({
            message: "Data cannot be updated"
        });
    };

    const { name, type, latitude, longtitude, open_time, close_time, description } = req.body;

    //id,name,latitude,longitude,x,y,type,image_path,open_time,close_time,description
    const p = 'data/places.csv';

    name && updcsv(p, id, 0, name);
    type && updcsv(p, id, 6, type);
    latitude && updcsv(p, id, 2, latitude);
    longtitude && updcsv(p, id, 3, longtitude);
    open_time && updcsv(p, id, 8, open_time);
    close_time && updcsv(p, id, 9, close_time);
    description && updcsv(p, id, 10, description);
    req.file && updcsv(p, id, 7, req.file.filename);

    res.status(200).json({
        message: 'Update success'
    });
});

// 2e
app.delete('/v1/place/:id', (req, res) => {
    const id = Number(req.params.id);

    if (!req.cookies.hash || req.cookies.role !== 'ADMIN') {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const deleting = delcsv('data/places.csv', id ?? -1);

    if (!id || deleting === null) {
        return res.status(400).json({
            message: "Data cannot be updated"
        });
    };

    res.status(200).json({
        message: 'Delete success'
    });
});

// задание 3
// 3a
app.get('v1/schedule', async (req, res) => {
    if (!req.cookies.hash || req.cookies.role !== 'ADMIN') {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const data = await readcsv('data/schedule.csv');

    res.status(200).json({
        data
    });
});

// 3b
app.post('/v1/schedule', (req, res) => {
    if (!req.cookies.hash || req.cookies.role !== 'ADMIN') {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const { line, from_place_id, to_place_id, departure_time, arrival_time, distance, speed } = req.body;

    //время отправки раньше времени прибытия
    if (unformat(arrival_time) > unformat(departure_time)) {
        res.status(422).json({
            message: 'Data cannot be processed'
        });
    };

    const places = r('data/schedule.csv').split('\n');
    const lastId = Number(places[places.length - 1]!.split(',')[0]);

    a('data/schedule.csv', `${lastId + 1},${line},${from_place_id},${to_place_id},${departure_time},${arrival_time},${distance},${speed},AVAILABLE`);

    res.status(200).json({
        message: 'Create success'
    });
});

// 3c
app.put('/v1/schedule/:id', (req, res) => {
    const id = Number(req.params.id);

    if (!req.cookies.hash || req.cookies.role !== 'ADMIN') {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    if (!id) {
        return res.status(400).json({
            message: "Data cannot be updated"
        });
    };

    const { line, from_place_id, to_place_id, departure_time, arrival_time, distance, speed } = req.body;

    //id,line,from_place_id,to_place_id,departure_time,arrival_time,distance,speed,status
    const p = 'data/schedule.csv';

    line && updcsv(p, id, 1, line);
    from_place_id && updcsv(p, id, 2, from_place_id);
    to_place_id && updcsv(p, id, 3, to_place_id);
    departure_time && updcsv(p, id, 4, departure_time);
    arrival_time && updcsv(p, id, 5, arrival_time);
    distance && updcsv(p, id, 6, distance);
    speed && updcsv(p, id, 7, speed);

    res.status(200).json({
        message: 'Update success'
    });
});

// 4d
app.delete('/v1/schedule/:id', (req, res) => {
    const id = Number(req.params.id);

    if (!req.cookies.hash || req.cookies.role !== 'ADMIN') {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const deleting = delcsv('data/schedule.csv', id ?? -1);

    if (!id || deleting === null) {
        return res.status(400).json({
            message: "Data cannot be updated"
        });
    };

    res.status(200).json({
        message: 'Delete success'
    });
});

// 4 задание 
// 4a
app.get('/v1/route/search/:from_id/:to_id/:dp_time', async (req, res) => {
    if (!req.cookies.hash) {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const { from_id, to_id, dp_time } = req.body;

    const csv: any = await readcsv('data/schedule.csv');

    const filt = dp_time ?
        csv.filter((a: any) => Number(a.from_place_id) >= Number(from_id) && Number(a.to_place_id) >= Number(to_id))
        : csv.filter((a: any) => Number(a.from_place_id) >= Number(from_id) && Number(a.to_place_id) >= Number(to_id) && unformat(a.departure_time) === unformat(dp_time));

    filt.sort((a: any, b: any) => unformat(b.departure_time) - unformat(a.departure_time));

    res.status(200).json({
        data: filt.splice(0, 5)
    });
});

// 4b
app.post('v1/route/selection', async (req, res) => {
    if (!req.cookies.hash) {
        return res.status(401).json({
            message: 'Unauthorized user'
        });
    };

    const { from_place_id, to_place_id } = req.body;

    const csv: any = await readcsv('data/history.csv');

    const filt = csv.filter((a: any) => Number(a.from_place_id) >= Number(from_place_id) && Number(a.to_place_id) >= Number(to_place_id));

    if (filt.length < 1) {
        return res.status(422).json({
            message: 'Data cannot be processed'
        });
    };

    const places = csv.slice();
    places.sort((a: any, b: any) => Number(a.id) - Number(b.id));

    const lastId = places[0].id;

    //id,username,from_place_id,to_place_id,schedule_ids
    a('data/history.csv', `${lastId + 1},${from_place_id},${to_place_id},${filt.map((a: any) => a.id)}`);

    res.status(200).json({
        message: 'Create success'
    });
});

app.listen(3000, err => err ? l(`err: ${err}`) : l('listening'));

